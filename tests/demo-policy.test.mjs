import test from "node:test";
import assert from "node:assert/strict";
import {
  getDemoRoleProfileUpdate,
  getDemoRoleRedirect,
  isAuthorizedDemoMember,
  transferDemoAssignments,
} from "../lib/demo/policy.js";

const user = { id: "user-1", app_metadata: { demo_mode: true } };
const profile = { id: "user-1", department_id: "dept-1" };
const department = { id: "dept-1", is_demo: true };

test("authorizes only the matching authenticated demo owner in a demo department", () => {
  assert.equal(isAuthorizedDemoMember(user, profile, department), true);
});
test("rejects a permanent account even if its profile points at a demo department", () => {
  assert.equal(isAuthorizedDemoMember({ id: user.id, app_metadata: {} }, profile, department), false);
});
test("rejects an untrusted demo metadata value", () => {
  assert.equal(isAuthorizedDemoMember({ id: user.id, app_metadata: { demo_mode: "true" } }, profile, department), false);
});
test("rejects a mismatched authenticated user and profile", () => {
  assert.equal(isAuthorizedDemoMember({ ...user, id: "other" }, profile, department), false);
});
test("rejects a profile attached to another department", () => {
  assert.equal(isAuthorizedDemoMember(user, profile, { id: "other", is_demo: true }), false);
});
test("rejects a permanent department", () => {
  assert.equal(isAuthorizedDemoMember(user, profile, { ...department, is_demo: false }), false);
});
test("maps HOD to a non-coordinator profile", () => {
  assert.deepEqual(getDemoRoleProfileUpdate("hod"), {
    role: "hod", is_coordinator: false, coordinator_section_id: null,
  });
});
test("maps faculty to a non-coordinator profile", () => {
  assert.deepEqual(getDemoRoleProfileUpdate("faculty"), {
    role: "faculty", is_coordinator: false, coordinator_section_id: null,
  });
});
test("maps coordinator to faculty role with the selected section", () => {
  assert.deepEqual(getDemoRoleProfileUpdate("coordinator", "section-1"), {
    role: "faculty", is_coordinator: true, coordinator_section_id: "section-1",
  });
});
test("returns the correct landing page for each demo role", () => {
  assert.equal(getDemoRoleRedirect("hod"), "/dashboard");
  assert.equal(getDemoRoleRedirect("faculty"), "/my-schedule");
  assert.equal(getDemoRoleRedirect("coordinator"), "/coordinator");
});
test("moves exactly two source assignments and preserves all other fields", () => {
  const entries = [
    { faculty_id: "source", section_id: "a", time_slot_id: "1", room_id: "r1" },
    { faculty_id: "other", section_id: "a", time_slot_id: "2", room_id: "r2" },
    { faculty_id: "source", section_id: "b", time_slot_id: "3", room_id: "r3" },
    { faculty_id: "source", section_id: "b", time_slot_id: "4", room_id: "r4" },
  ];
  const result = transferDemoAssignments(entries, "source", "target", 2);
  assert.deepEqual(result.map(x => x.faculty_id), ["target", "other", "target", "source"]);
  assert.equal(result[0].time_slot_id, "1");
  assert.equal(result[0].room_id, "r1");
  assert.deepEqual(entries[0], { faculty_id: "source", section_id: "a", time_slot_id: "1", room_id: "r1" });
});
test("fails closed when there are not enough source assignments", () => {
  assert.throws(
    () => transferDemoAssignments([{ faculty_id: "source" }], "source", "target", 2),
    /Expected to transfer 2 assignments, but found 1/,
  );
});
test("rejects invalid transfer counts", () => {
  assert.throws(() => transferDemoAssignments([], "source", "target", 0), /positive integer/);
});
