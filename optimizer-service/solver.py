"""
LoadBalance optimizer — Google OR-Tools CP-SAT.

Models the spec's hard constraints directly:
  - one assignment per (section, time slot)      -> a section can't double-book a period
  - one assignment per (faculty, time slot)       -> a faculty can't be in two places at once
  - only a qualified faculty member may teach a course (faculty_courses.is_qualified)
  - each course meets exactly `sessions_per_week` times for its section
  - weekly faculty hours must not exceed their designation's cap — HARD in the
    normal scheduling path, relaxed with an explicit penalty + exception
    report in the mandatory-leave path (spec section 8/10: "if no fully
    compliant solution exists, calculate temporary extra hours and present
    the exception clearly for HOD approval" — never silently violate it).

Soft objective (spec: "minimizing timetable changes... faculty imbalance and
disruption"): maximise how many sessions keep their *exact* previous
(slot, faculty) pairing from `current_assignments`, so the solver prefers
the smallest possible diff over an unrelated-but-equally-valid new plan.
"""

from dataclasses import dataclass, field
from ortools.sat.python import cp_model


@dataclass
class CourseRequirement:
    section_id: str
    course_id: str
    sessions_per_week: int
    hours_per_session: float
    qualified_faculty_ids: list[str]


@dataclass
class FacultyLimit:
    faculty_id: str
    weekly_hours_cap: float


@dataclass
class ExistingAssignment:
    section_id: str
    course_id: str
    time_slot_id: str
    faculty_id: str


@dataclass
class OptimizeRequest:
    time_slot_ids: list[str]
    requirements: list[CourseRequirement]
    faculty_limits: list[FacultyLimit]
    current_assignments: list[ExistingAssignment] = field(default_factory=list)
    # faculty_id -> set of time_slot_ids they are UNAVAILABLE for (e.g. on leave)
    unavailable: dict[str, set[str]] = field(default_factory=dict)
    # if True, weekly cap becomes a soft constraint with a large penalty
    # instead of a hard one — used for the mandatory-leave exception path
    allow_cap_exception: bool = False


@dataclass
class SessionAssignment:
    section_id: str
    course_id: str
    time_slot_id: str
    faculty_id: str
    changed_from_current: bool


@dataclass
class OptimizeResult:
    status: str  # "optimal" | "feasible" | "infeasible"
    assignments: list[SessionAssignment]
    changes_count: int
    faculty_hours: dict[str, float]
    exceptions: dict[str, float]  # faculty_id -> extra hours over their cap, only when allow_cap_exception


def solve(req: OptimizeRequest, time_limit_seconds: float = 10.0) -> OptimizeResult:
    model = cp_model.CpModel()

    # x[(section, course, slot, faculty)] = 1 if that session is scheduled there
    x: dict[tuple[str, str, str, str], cp_model.IntVar] = {}
    for r in req.requirements:
        for slot_id in req.time_slot_ids:
            for faculty_id in r.qualified_faculty_ids:
                if slot_id in req.unavailable.get(faculty_id, set()):
                    continue  # faculty unavailable at this slot — no variable at all
                x[(r.section_id, r.course_id, slot_id, faculty_id)] = model.NewBoolVar(
                    f"x_{r.section_id}_{r.course_id}_{slot_id}_{faculty_id}"
                )

    # --- hard constraint: each course gets exactly sessions_per_week sessions ---
    for r in req.requirements:
        vars_for_req = [
            x[(r.section_id, r.course_id, slot_id, faculty_id)]
            for slot_id in req.time_slot_ids
            for faculty_id in r.qualified_faculty_ids
            if (r.section_id, r.course_id, slot_id, faculty_id) in x
        ]
        if not vars_for_req:
            return OptimizeResult("infeasible", [], 0, {}, {})
        model.Add(sum(vars_for_req) == r.sessions_per_week)

    # --- hard constraint: a section can't double-book a time slot ---
    sections = {r.section_id for r in req.requirements}
    for section_id in sections:
        for slot_id in req.time_slot_ids:
            vars_here = [
                v
                for (s, c, sl, f), v in x.items()
                if s == section_id and sl == slot_id
            ]
            if vars_here:
                model.Add(sum(vars_here) <= 1)

    # --- hard constraint: a faculty member can't be in two places at once ---
    faculty_ids = {f for r in req.requirements for f in r.qualified_faculty_ids}
    for faculty_id in faculty_ids:
        for slot_id in req.time_slot_ids:
            vars_here = [
                v
                for (s, c, sl, f), v in x.items()
                if f == faculty_id and sl == slot_id
            ]
            if vars_here:
                model.Add(sum(vars_here) <= 1)

    # --- weekly hour cap: hard, or soft-with-penalty in exception mode ---
    hours_per_session_by_req = {(r.section_id, r.course_id): r.hours_per_session for r in req.requirements}
    cap_by_faculty = {fl.faculty_id: fl.weekly_hours_cap for fl in req.faculty_limits}
    overflow_vars: dict[str, cp_model.IntVar] = {}

    for faculty_id in faculty_ids:
        weighted_terms = []
        for (s, c, sl, f), v in x.items():
            if f == faculty_id:
                hrs = hours_per_session_by_req[(s, c)]
                # CP-SAT wants integers — hours are scaled by 2 so half-hour
                # granularity survives (avoids float coefficients entirely).
                weighted_terms.append((v, int(round(hrs * 2))))

        total_scaled = sum(v * coef for v, coef in weighted_terms) if weighted_terms else 0
        cap_scaled = int(round(cap_by_faculty.get(faculty_id, 999) * 2))

        if req.allow_cap_exception:
            overflow = model.NewIntVar(0, 10_000, f"overflow_{faculty_id}")
            model.Add(total_scaled - cap_scaled <= overflow)
            overflow_vars[faculty_id] = overflow
        else:
            model.Add(total_scaled <= cap_scaled)

    # --- soft objective: keep as many existing assignments as possible ---
    current_lookup = {
        (a.section_id, a.course_id, a.time_slot_id): a.faculty_id for a in req.current_assignments
    }
    kept_terms = []
    for (s, c, sl, f), v in x.items():
        if current_lookup.get((s, c, sl)) == f:
            kept_terms.append(v)

    if req.allow_cap_exception:
        # Minimise total exception overflow first and foremost (spec: exceptions
        # are a last resort), then maximise plan stability as a tiebreaker.
        model.Minimize(sum(overflow_vars.values()) * 1000 - sum(kept_terms))
    else:
        model.Maximize(sum(kept_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    solver.parameters.num_search_workers = 8
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return OptimizeResult("infeasible", [], 0, {}, {})

    assignments = []
    faculty_hours: dict[str, float] = {fid: 0.0 for fid in faculty_ids}
    changes = 0
    for (s, c, sl, f), v in x.items():
        if solver.Value(v) == 1:
            was_current = current_lookup.get((s, c, sl)) == f
            if not was_current:
                changes += 1
            assignments.append(SessionAssignment(s, c, sl, f, not was_current))
            faculty_hours[f] += hours_per_session_by_req[(s, c)]

    exceptions = {}
    if req.allow_cap_exception:
        for faculty_id, overflow_var in overflow_vars.items():
            overflow_value = solver.Value(overflow_var) / 2.0
            if overflow_value > 0:
                exceptions[faculty_id] = overflow_value

    return OptimizeResult(
        status="optimal" if status == cp_model.OPTIMAL else "feasible",
        assignments=assignments,
        changes_count=changes,
        faculty_hours=faculty_hours,
        exceptions=exceptions,
    )
