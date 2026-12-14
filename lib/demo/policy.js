/**
 * Small, dependency-free demo authorization and role helpers.
 * Kept separate so the security boundaries can be exercised with Node's
 * built-in test runner without a live Supabase project.
 */

/** @typedef {"hod" | "faculty" | "coordinator"} DemoRole */

/**
 * @param {{ id?: string, app_metadata?: Record<string, unknown> } | null | undefined} user
 * @param {{ id?: string, department_id?: string | null } | null | undefined} profile
 * @param {{ id?: string, is_demo?: boolean } | null | undefined} department
 */
export function isAuthorizedDemoMember(user, profile, department) {
  return Boolean(
    user?.id &&
    user.id === profile?.id &&
    user.app_metadata?.demo_mode === true &&
    profile.department_id &&
    profile.department_id === department?.id &&
    department.is_demo === true
  );
}

/** @param {DemoRole} role @param {string | null} coordinatorSectionId */
export function getDemoRoleProfileUpdate(role, coordinatorSectionId = null) {
  return {
    role: role === "hod" ? "hod" : "faculty",
    is_coordinator: role === "coordinator",
    coordinator_section_id: role === "coordinator" ? coordinatorSectionId : null,
  };
}

/** @param {DemoRole} role */
export function getDemoRoleRedirect(role) {
  if (role === "hod") return "/dashboard";
  if (role === "coordinator") return "/coordinator";
  return "/my-schedule";
}

/**
 * Reassign exactly the requested number of source-faculty timetable entries.
 * All other assignment fields are preserved.
 * @param {Array<Record<string, any>>} entries
 * @param {string} sourceFacultyId
 * @param {string} targetFacultyId
 * @param {number} transferCount
 */
export function transferDemoAssignments(entries, sourceFacultyId, targetFacultyId, transferCount = 2) {
  if (!Number.isInteger(transferCount) || transferCount < 1) {
    throw new Error("Transfer count must be a positive integer");
  }
  let moved = 0;
  const updated = entries.map((entry) => {
    const shouldMove = moved < transferCount && entry.faculty_id === sourceFacultyId;
    if (shouldMove) moved += 1;
    return shouldMove ? { ...entry, faculty_id: targetFacultyId } : { ...entry };
  });
  if (moved !== transferCount) {
    throw new Error(`Expected to transfer ${transferCount} assignments, but found ${moved}`);
  }
  return updated;
}
