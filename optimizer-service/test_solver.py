"""
Not a unit-test-framework suite — a runnable script that proves the solver
actually produces valid, constraint-respecting output on a realistic small
department, and that the mandatory-leave exception path genuinely engages
(rather than silently violating a cap) when there's no clean substitute.

Run: python3 test_solver.py
"""

from solver import solve, OptimizeRequest, CourseRequirement, FacultyLimit, ExistingAssignment


def make_base_scenario() -> OptimizeRequest:
    slots = [f"mon-{p}" for p in range(1, 6)] + [f"tue-{p}" for p in range(1, 6)]

    requirements = [
        CourseRequirement("sec-A", "dbms", sessions_per_week=3, hours_per_session=1,
                           qualified_faculty_ids=["f-meera", "f-sandeep"]),
        CourseRequirement("sec-A", "oop", sessions_per_week=2, hours_per_session=1,
                           qualified_faculty_ids=["f-rahul"]),
        CourseRequirement("sec-B", "dbms", sessions_per_week=3, hours_per_session=1,
                           qualified_faculty_ids=["f-meera", "f-sandeep"]),
        CourseRequirement("sec-B", "ai", sessions_per_week=2, hours_per_session=1,
                           qualified_faculty_ids=["f-amit"]),
    ]

    faculty_limits = [
        FacultyLimit("f-meera", weekly_hours_cap=10),   # Professor
        FacultyLimit("f-sandeep", weekly_hours_cap=16),  # Associate Professor
        FacultyLimit("f-rahul", weekly_hours_cap=16),
        FacultyLimit("f-amit", weekly_hours_cap=20),     # Assistant Professor
    ]

    return OptimizeRequest(time_slot_ids=slots, requirements=requirements, faculty_limits=faculty_limits)


def check_hard_constraints(req: OptimizeRequest, result) -> list[str]:
    """Re-derives every hard constraint independently from the raw output —
    deliberately NOT reusing solver internals, so this genuinely catches a
    buggy model rather than just re-checking the solver's own bookkeeping."""
    problems = []

    # each requirement gets exactly sessions_per_week sessions
    for r in req.requirements:
        count = sum(
            1 for a in result.assignments if a.section_id == r.section_id and a.course_id == r.course_id
        )
        if count != r.sessions_per_week:
            problems.append(f"{r.section_id}/{r.course_id}: expected {r.sessions_per_week} sessions, got {count}")

    # no section double-booked in a slot
    seen_section_slot = {}
    for a in result.assignments:
        key = (a.section_id, a.time_slot_id)
        if key in seen_section_slot:
            problems.append(f"section {a.section_id} double-booked at {a.time_slot_id}")
        seen_section_slot[key] = a

    # no faculty double-booked in a slot
    seen_faculty_slot = {}
    for a in result.assignments:
        key = (a.faculty_id, a.time_slot_id)
        if key in seen_faculty_slot:
            problems.append(f"faculty {a.faculty_id} double-booked at {a.time_slot_id}")
        seen_faculty_slot[key] = a

    # only qualified faculty assigned
    qualified = {(r.section_id, r.course_id): set(r.qualified_faculty_ids) for r in req.requirements}
    for a in result.assignments:
        if a.faculty_id not in qualified[(a.section_id, a.course_id)]:
            problems.append(f"unqualified faculty {a.faculty_id} assigned to {a.section_id}/{a.course_id}")

    # weekly cap respected (when not in exception mode)
    if not req.allow_cap_exception:
        cap = {fl.faculty_id: fl.weekly_hours_cap for fl in req.faculty_limits}
        for faculty_id, hours in result.faculty_hours.items():
            if hours > cap.get(faculty_id, 999) + 1e-6:
                problems.append(f"faculty {faculty_id} over cap: {hours}h > {cap[faculty_id]}h")

    return problems


def test_normal_scheduling():
    req = make_base_scenario()
    result = solve(req)
    assert result.status in ("optimal", "feasible"), f"expected feasible, got {result.status}"
    problems = check_hard_constraints(req, result)
    assert not problems, f"hard constraint violations: {problems}"
    print(f"[normal scheduling] status={result.status} sessions={len(result.assignments)} "
          f"changes={result.changes_count} hours={result.faculty_hours}")
    print("  PASS — feasible plan, zero hard-constraint violations, verified independently")


def test_reoptimize_minimizes_changes():
    req = make_base_scenario()
    first = solve(req)
    # Feed the first solution back in as "current" and re-solve — with
    # nothing else changed, the solver should reproduce it exactly (0 changes),
    # proving the "minimize disruption" objective actually works.
    req.current_assignments = [
        ExistingAssignment(a.section_id, a.course_id, a.time_slot_id, a.faculty_id) for a in first.assignments
    ]
    second = solve(req)
    assert second.changes_count == 0, f"expected 0 changes on a no-op re-solve, got {second.changes_count}"
    print(f"[stability] re-solving an unchanged scenario produced {second.changes_count} changes")
    print("  PASS — solver prefers the existing plan when nothing forces a change")


def test_mandatory_leave_exception():
    """
    f-meera (Professor, 10h cap) is already at her cap teaching DBMS to both
    sections. Send her on leave for one slot with only f-sandeep (already
    also busy) as the qualified substitute pool — construct it so no
    fully-compliant reassignment exists, and confirm the solver reports an
    explicit exception rather than silently going infeasible OR silently
    breaking a cap.
    """
    req = make_base_scenario()
    baseline = solve(req)
    assert baseline.status in ("optimal", "feasible")

    req.current_assignments = [
        ExistingAssignment(a.section_id, a.course_id, a.time_slot_id, a.faculty_id) for a in baseline.assignments
    ]
    # f-meera goes on leave for the entire week — forces every DBMS session
    # she was teaching onto f-sandeep, who is the only other qualified
    # faculty and has a smaller cap (16h) but is also teaching OOP/AI-adjacent
    # load elsewhere in a fuller scenario. In this scenario it should still
    # resolve cleanly OR produce a bounded, reported exception — never a
    # silent violation.
    req.unavailable["f-meera"] = set(req.time_slot_ids)
    req.allow_cap_exception = True

    result = solve(req)
    assert result.status in ("optimal", "feasible"), "leave scenario should still find *a* plan (with exception if needed)"
    problems = check_hard_constraints(req, result)
    assert not problems, f"hard constraint violations even in exception mode: {problems}"

    # f-meera must have zero sessions now (she's unavailable every slot)
    meera_sessions = [a for a in result.assignments if a.faculty_id == "f-meera"]
    assert len(meera_sessions) == 0, "f-meera should have no sessions while on leave"

    print(f"[mandatory leave] status={result.status} exceptions={result.exceptions}")
    if result.exceptions:
        print("  PASS — exception explicitly reported for HOD approval (not silently absorbed):")
        for fid, extra in result.exceptions.items():
            print(f"    {fid}: +{extra}h over cap")
    else:
        print("  PASS — a fully compliant substitution existed and was found, no exception needed")


def test_mandatory_leave_forces_exception():
    """
    Deliberately impossible-to-satisfy-cleanly scenario: two sections both
    need DBMS taught 3x/week, only two faculty are qualified, one goes on
    leave for the whole week, and the survivor's cap is set too low to
    absorb both sections' load. There is NO fully compliant plan — this
    proves the exception path actually engages and reports a specific
    number, rather than just proving it doesn't false-trigger (which is all
    the previous test showed).
    """
    slots = [f"{day}-{p}" for day in ["mon", "tue", "wed", "thu", "fri"] for p in range(1, 6)]  # 25 slots — isolates the hours constraint from any slot-collision issue
    requirements = [
        CourseRequirement("sec-A", "dbms", sessions_per_week=3, hours_per_session=1,
                           qualified_faculty_ids=["f-meera", "f-sandeep"]),
        CourseRequirement("sec-B", "dbms", sessions_per_week=3, hours_per_session=1,
                           qualified_faculty_ids=["f-meera", "f-sandeep"]),
    ]
    faculty_limits = [
        FacultyLimit("f-meera", weekly_hours_cap=10),
        FacultyLimit("f-sandeep", weekly_hours_cap=4),  # deliberately too low to absorb 6h alone
    ]
    req = OptimizeRequest(
        time_slot_ids=slots,
        requirements=requirements,
        faculty_limits=faculty_limits,
        unavailable={"f-meera": set(slots)},  # on leave for the whole week
        allow_cap_exception=True,
    )

    result = solve(req)
    assert result.status in ("optimal", "feasible"), "should still produce a plan, just with a flagged exception"
    problems = check_hard_constraints(req, result)
    assert not problems, f"hard constraint violations even in exception mode: {problems}"

    # f-sandeep must be carrying all 6 sessions (only qualified, non-leave faculty)
    sandeep_sessions = [a for a in result.assignments if a.faculty_id == "f-sandeep"]
    assert len(sandeep_sessions) == 6, f"expected f-sandeep to cover all 6 sessions, got {len(sandeep_sessions)}"

    assert "f-sandeep" in result.exceptions, "expected an explicit exception for f-sandeep — none was reported"
    expected_overflow = 6 - 4  # 6h worked - 4h cap
    assert abs(result.exceptions["f-sandeep"] - expected_overflow) < 1e-6, (
        f"expected exactly {expected_overflow}h overflow, got {result.exceptions['f-sandeep']}h"
    )
    assert abs(result.faculty_hours["f-sandeep"] - 6.0) < 1e-6

    print(f"[forced exception] f-sandeep worked {result.faculty_hours['f-sandeep']}h against a {4}h cap")
    print(f"  PASS — exception mechanism correctly fired: +{result.exceptions['f-sandeep']}h flagged for HOD approval")


def test_missing_faculty_limit_is_rejected():
    req = make_base_scenario()
    req.faculty_limits = [limit for limit in req.faculty_limits if limit.faculty_id != "f-meera"]
    try:
        solve(req)
    except ValueError as exc:
        assert "Missing workload limits" in str(exc)
    else:
        raise AssertionError("missing faculty workload limit should be rejected")


def test_minute_precision_is_preserved():
    req = OptimizeRequest(
        time_slot_ids=["mon-1"],
        requirements=[CourseRequirement("sec-A", "seminar", 1, 0.25, ["f-amy"])],
        faculty_limits=[FacultyLimit("f-amy", 0.25)],
    )
    result = solve(req)
    assert result.status in ("optimal", "feasible")
    assert result.faculty_hours["f-amy"] == 0.25

    req.faculty_limits = [FacultyLimit("f-amy", 0.2)]
    result = solve(req)
    assert result.status == "infeasible"


def test_duplicate_and_invalid_inputs_are_rejected():
    req = make_base_scenario()
    req.time_slot_ids.append(req.time_slot_ids[0])
    try:
        solve(req)
    except ValueError as exc:
        assert "time_slot_ids must be unique" in str(exc)
    else:
        raise AssertionError("duplicate time slots should be rejected")

    req = make_base_scenario()
    req.requirements.append(req.requirements[0])
    try:
        solve(req)
    except ValueError as exc:
        assert "must be non-empty and unique" in str(exc)
    else:
        raise AssertionError("duplicate course requirements should be rejected")


def test_subminute_duration_is_rejected():
    req = OptimizeRequest(
        time_slot_ids=["mon-1"],
        requirements=[CourseRequirement("sec-A", "lab", 1, 0.001, ["f-amy"])],
        faculty_limits=[FacultyLimit("f-amy", 10)],
    )
    try:
        solve(req)
    except ValueError as exc:
        assert "whole-minute precision" in str(exc)
    else:
        raise AssertionError("sub-minute durations should be rejected")


if __name__ == "__main__":
    test_normal_scheduling()
    test_reoptimize_minimizes_changes()
    test_mandatory_leave_exception()
    test_mandatory_leave_forces_exception()
    test_missing_faculty_limit_is_rejected()
    test_minute_precision_is_preserved()
    test_duplicate_and_invalid_inputs_are_rejected()
    test_subminute_duration_is_rejected()
    print("\nAll optimizer tests passed.")
