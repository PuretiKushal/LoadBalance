"use server";

import { revalidatePath } from "next/cache";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { callOptimizer, type OptimizeCourseRequirement } from "@/lib/optimizer/client";
import { notifyUser } from "@/lib/notifications/dispatch";
import { daysOfWeekBetween } from "@/lib/scheduling/dateUtils";
import { claimProposalDecision, hasValidProposalLineage, isCurrentBaseVersion, isSimulationAwaitingDecision } from "@/lib/scheduling/lifecycle";

async function requireHod(): Promise<
  | { ok: true; profile: NonNullable<Awaited<ReturnType<typeof getCurrentProfile>>>; departmentId: string }
  | { ok: false; error: string }
> {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "hod" && profile.role !== "admin")) {
    return { ok: false, error: "Only an HOD can run scheduling" };
  }
  if (!profile.department_id) return { ok: false, error: "Your account isn't linked to a department yet" };
  return { ok: true, profile, departmentId: profile.department_id };
}

function parseSessionsPerWeek(notes: string | null): number {
  const match = notes?.match(/sessions_per_week:(\d+)/);
  return match ? parseInt(match[1], 10) : 1;
}

/**
 * Every department needs a version-1 base to simulate against, even before
 * anything's ever been published — this is that bootstrap, created once
 * and reused as the base for every simulation until something gets
 * approved and becomes the new latest version.
 */
async function getOrCreateBaseVersion(departmentId: string) {
  const supabase = await createClient();
  // A rejected proposal must never become the base for the next run.
  // Prefer the currently published plan; before the first publication, reuse
  // the latest draft. Proposed/rejected versions are never used as a base.
  const { data: published } = await supabase
    .from("plan_versions")
    .select("*")
    .eq("department_id", departmentId)
    .eq("status", "published")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (published) return published;

  const { data: draft } = await supabase
    .from("plan_versions")
    .select("*")
    .eq("department_id", departmentId)
    .eq("status", "draft")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (draft) return draft;

  const { data: latest } = await supabase
    .from("plan_versions")
    .select("version_number")
    .eq("department_id", departmentId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: created, error } = await supabase
    .from("plan_versions")
    .insert({ department_id: departmentId, version_number: (latest?.version_number ?? 0) + 1, status: "draft" })
    .select()
    .single();
  if (error || !created) throw error ?? new Error("Could not create base plan version");
  return created;
}

async function discardIncompleteProposal(supabase: Awaited<ReturnType<typeof createClient>>, versionId: string) {
  // Child timetable/workload rows cascade with the version. Only remove a
  // version that is still a proposal, never a published plan.
  await supabase.from("plan_versions").delete().eq("id", versionId).eq("status", "proposed");
}

async function gatherOptimizerInputs(departmentId: string) {
  const supabase = await createClient();
  const [{ data: courses }, { data: timeSlots }, { data: qualifications }, { data: facultyProfiles }, { data: limits }] =
    await Promise.all([
      supabase.from("courses").select("*").eq("department_id", departmentId),
      supabase.from("time_slots").select("*").eq("department_id", departmentId),
      supabase.from("faculty_courses").select("*").eq("is_qualified", true).not("section_id", "is", null),
      supabase.from("profiles").select("id, designation").eq("department_id", departmentId).eq("role", "faculty"),
      supabase.from("workload_limits").select("*"),
    ]);

  if (!courses?.length) return { error: "Add at least one course before running a simulation" as const };
  if (!timeSlots?.length) return { error: "Generate the weekly time-slot grid before running a simulation" as const };
  if (!qualifications?.length) {
    return { error: "Assign at least one faculty member to a course + section before running a simulation" as const };
  }

  const courseById = new Map(courses.map((c) => [c.id, c]));
  const limitByDesignation = new Map((limits ?? []).map((l) => [l.designation, l.weekly_hours]));

  const reqKey = (courseId: string, sectionId: string) => `${courseId}::${sectionId}`;
  const requirementMap = new Map<string, OptimizeCourseRequirement>();
  for (const q of qualifications) {
    if (!q.section_id) continue;
    const course = courseById.get(q.course_id);
    if (!course) continue;
    const key = reqKey(q.course_id, q.section_id);
    if (!requirementMap.has(key)) {
      requirementMap.set(key, {
        section_id: q.section_id,
        course_id: q.course_id,
        sessions_per_week: parseSessionsPerWeek(course.qualification_notes),
        hours_per_session: Number(course.required_hours),
        qualified_faculty_ids: [],
      });
    }
    const qualifiedIds = requirementMap.get(key)!.qualified_faculty_ids;
    if (!qualifiedIds.includes(q.faculty_id)) qualifiedIds.push(q.faculty_id);
  }

  const qualifiedFacultyIds = new Set(
    [...requirementMap.values()].flatMap((requirement) => requirement.qualified_faculty_ids)
  );
  const facultyById = new Map((facultyProfiles ?? []).map((faculty) => [faculty.id, faculty]));
  const faculty_limits = [];
  for (const facultyId of qualifiedFacultyIds) {
    const faculty = facultyById.get(facultyId);
    if (!faculty?.designation) {
      return { error: `Set a designation for qualified faculty member ${facultyId} before running a simulation` as const };
    }
    const weeklyHoursCap = limitByDesignation.get(faculty.designation);
    if (weeklyHoursCap == null) {
      return { error: `Configure a weekly workload limit for the ${faculty.designation} designation before running a simulation` as const };
    }
    faculty_limits.push({ faculty_id: facultyId, weekly_hours_cap: weeklyHoursCap });
  }

  return { ok: true as const, courseById, timeSlots, requirementMap, faculty_limits };
}

export async function runSimulation() {
  const auth = await requireHod();
  if (!auth.ok) return { error: auth.error };
  const { profile, departmentId } = auth;

  const inputs = await gatherOptimizerInputs(departmentId);
  if ("error" in inputs) return { error: inputs.error };
  const { courseById, timeSlots, requirementMap, faculty_limits } = inputs;

  const supabase = await createClient();
  const baseVersion = await getOrCreateBaseVersion(departmentId);
  const { data: existingEntries, error: existingEntriesError } = await supabase
    .from("timetable_entries")
    .select("section_id, course_id, time_slot_id, faculty_id")
    .eq("plan_version_id", baseVersion.id);
  if (existingEntriesError) return { error: "Could not load the current timetable: " + existingEntriesError.message };

  const optimizeResult = await callOptimizer({
    time_slot_ids: timeSlots.map((s) => s.id),
    requirements: [...requirementMap.values()],
    faculty_limits,
    current_assignments: existingEntries ?? [],
    unavailable: {},
    allow_cap_exception: false,
  });

  if (optimizeResult.status !== "optimal" && optimizeResult.status !== "feasible") {
    return {
      error: optimizeResult.status === "infeasible"
        ? "No feasible schedule exists with the current setup — likely too few qualified faculty for the required sessions, or not enough time slots. Try adding more time slots or faculty qualifications."
        : "The optimizer could not complete this request. No timetable proposal was created; please retry or simplify the scheduling inputs.",
    };
  }

  if (optimizeResult.assignments.length === 0) {
    return { error: "The optimizer returned an empty timetable. No proposal was created; check the course requirements and available slots." };
  }

  const { data: newVersion, error: versionError } = await supabase
    .from("plan_versions")
    .insert({
      department_id: departmentId,
      version_number: baseVersion.version_number + 1,
      status: "proposed",
      based_on_version_id: baseVersion.id,
    })
    .select()
    .single();
  if (versionError || !newVersion) return { error: versionError?.message ?? "Could not create proposed plan version" };

  if (optimizeResult.assignments.length > 0) {
    const { error: entriesError } = await supabase.from("timetable_entries").insert(
      optimizeResult.assignments.map((a) => ({
        plan_version_id: newVersion.id,
        section_id: a.section_id,
        course_id: a.course_id,
        faculty_id: a.faculty_id,
        time_slot_id: a.time_slot_id,
      }))
    );
    if (entriesError) {
      await discardIncompleteProposal(supabase, newVersion.id);
      return { error: "Could not save the proposed timetable: " + entriesError.message };
    }

    const { error: workloadError } = await supabase.from("workload_entries").insert(
      optimizeResult.assignments.map((a) => ({
        faculty_id: a.faculty_id,
        plan_version_id: newVersion.id,
        responsibility_type: "teaching" as const,
        weekly_hours: courseById.get(a.course_id)?.required_hours ?? 0,
      }))
    );
    if (workloadError) {
      await discardIncompleteProposal(supabase, newVersion.id);
      return { error: "Could not save proposed workload totals: " + workloadError.message };
    }
  }

  const hasExceptions = Object.keys(optimizeResult.exceptions).length > 0;
  const { data: simulation, error: simError } = await supabase
    .from("simulations")
    .insert({
      base_version_id: baseVersion.id,
      proposed_version_id: newVersion.id,
      status: hasExceptions ? "exception_required" : "valid",
      conflicts: [],
      extra_hours_summary: hasExceptions ? optimizeResult.exceptions : null,
    })
    .select()
    .single();
  if (simError || !simulation) {
    await discardIncompleteProposal(supabase, newVersion.id);
    return { error: simError?.message ?? "Could not record simulation" };
  }

  const admin = createServiceRoleClient();
  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "simulation.created",
    entity_type: "simulations",
    entity_id: simulation.id,
    after: { proposedVersionId: newVersion.id, changes: optimizeResult.changes_count, exceptions: optimizeResult.exceptions },
  });

  revalidatePath("/schedule");
  return { success: true, simulationId: simulation.id, changesCount: optimizeResult.changes_count, exceptions: optimizeResult.exceptions };
}

/**
 * Spec section 9/10: mandatory leave gets a dedicated optimization path —
 * the affected faculty is marked unavailable for every slot their leave
 * dates touch, cap violations are allowed but tracked (allow_cap_exception),
 * and the resulting simulation is linked back to the originating request
 * (simulations.request_id) so approving/rejecting it also closes out the
 * leave request itself. This is what turns "approve this leave" into an
 * actual rescheduling attempt instead of just a status flip.
 */
export async function runLeaveOptimization(requestId: string) {
  const auth = await requireHod();
  if (!auth.ok) return { error: auth.error };
  const { profile, departmentId } = auth;

  const supabase = await createClient();
  const { data: request } = await supabase.from("requests").select("requester_id, type, status").eq("id", requestId).single();
  if (!request || request.type !== "leave") return { error: "This isn't a leave request" };
  if (request.status !== "pending" && request.status !== "analyzed") {
    return { error: "This leave request has already been simulated or processed" };
  }

  const { data: leave } = await supabase.from("leave_requests").select("*").eq("request_id", requestId).single();
  if (!leave) return { error: "Leave details not found" };

  const inputs = await gatherOptimizerInputs(departmentId);
  if ("error" in inputs) return { error: inputs.error };
  const { courseById, timeSlots, requirementMap, faculty_limits } = inputs;

  const affectedDays = daysOfWeekBetween(leave.start_date, leave.end_date);
  const unavailableSlotIds = timeSlots.filter((s) => affectedDays.has(s.day_of_week)).map((s) => s.id);

  const baseVersion = await getOrCreateBaseVersion(departmentId);
  const { data: existingEntries, error: existingEntriesError } = await supabase
    .from("timetable_entries")
    .select("section_id, course_id, time_slot_id, faculty_id")
    .eq("plan_version_id", baseVersion.id);
  if (existingEntriesError) return { error: "Could not load the current timetable: " + existingEntriesError.message };

  const optimizeResult = await callOptimizer({
    time_slot_ids: timeSlots.map((s) => s.id),
    requirements: [...requirementMap.values()],
    faculty_limits,
    current_assignments: existingEntries ?? [],
    unavailable: { [request.requester_id]: unavailableSlotIds },
    allow_cap_exception: true,
  });

  if (optimizeResult.status !== "optimal" && optimizeResult.status !== "feasible") {
    return {
      error: optimizeResult.status === "infeasible"
        ? "No reassignment exists even allowing temporary extra hours — likely no other qualified faculty exist for this person's courses. This needs manual handling."
        : "The optimizer could not complete this leave rescheduling request. No timetable proposal was created; please retry or handle the leave manually.",
    };
  }

  if (optimizeResult.assignments.length === 0) {
    return { error: "The optimizer returned an empty timetable. No proposal was created; check the course requirements and available slots." };
  }

  const { data: newVersion, error: versionError } = await supabase
    .from("plan_versions")
    .insert({
      department_id: departmentId,
      version_number: baseVersion.version_number + 1,
      status: "proposed",
      based_on_version_id: baseVersion.id,
    })
    .select()
    .single();
  if (versionError || !newVersion) return { error: versionError?.message ?? "Could not create proposed plan version" };

  if (optimizeResult.assignments.length > 0) {
    const { error: entriesError } = await supabase.from("timetable_entries").insert(
      optimizeResult.assignments.map((a) => ({
        plan_version_id: newVersion.id,
        section_id: a.section_id,
        course_id: a.course_id,
        faculty_id: a.faculty_id,
        time_slot_id: a.time_slot_id,
      }))
    );
    if (entriesError) {
      await discardIncompleteProposal(supabase, newVersion.id);
      return { error: "Could not save the proposed timetable: " + entriesError.message };
    }

    const { error: workloadError } = await supabase.from("workload_entries").insert(
      optimizeResult.assignments.map((a) => ({
        faculty_id: a.faculty_id,
        plan_version_id: newVersion.id,
        responsibility_type: "teaching" as const,
        weekly_hours: courseById.get(a.course_id)?.required_hours ?? 0,
      }))
    );
    if (workloadError) {
      await discardIncompleteProposal(supabase, newVersion.id);
      return { error: "Could not save proposed workload totals: " + workloadError.message };
    }
  }

  const hasExceptions = Object.keys(optimizeResult.exceptions).length > 0;
  const { data: simulation, error: simError } = await supabase
    .from("simulations")
    .insert({
      request_id: requestId,
      base_version_id: baseVersion.id,
      proposed_version_id: newVersion.id,
      status: hasExceptions ? "exception_required" : "valid",
      conflicts: [],
      extra_hours_summary: hasExceptions ? optimizeResult.exceptions : null,
    })
    .select()
    .single();
  if (simError || !simulation) {
    await discardIncompleteProposal(supabase, newVersion.id);
    return { error: simError?.message ?? "Could not record simulation" };
  }

  const { data: updatedRequest, error: requestUpdateError } = await supabase
    .from("requests")
    .update({ status: "simulated" })
    .eq("id", requestId)
    .in("status", ["pending", "analyzed"])
    .select("id")
    .maybeSingle();
  if (requestUpdateError || !updatedRequest) {
    await supabase.from("simulations").delete().eq("id", simulation.id);
    await discardIncompleteProposal(supabase, newVersion.id);
    return { error: requestUpdateError?.message ?? "This leave request was processed elsewhere. No proposal was retained." };
  }

  const admin = createServiceRoleClient();
  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "leave_simulation.created",
    entity_type: "simulations",
    entity_id: simulation.id,
    after: { requestId, proposedVersionId: newVersion.id, exceptions: optimizeResult.exceptions },
  });

  revalidatePath("/leave");
  revalidatePath("/schedule");
  return { success: true, simulationId: simulation.id, exceptions: optimizeResult.exceptions, status: simulation.status };
}

export async function approveSimulation(simulationId: string) {
  const auth = await requireHod();
  if (!auth.ok) return { error: auth.error };
  const { profile, departmentId } = auth;

  const supabase = await createClient();
  const { data: simulation, error: fetchError } = await supabase
    .from("simulations")
    .select("id, status, base_version_id, proposed_version_id, request_id")
    .eq("id", simulationId)
    .single();
  if (fetchError || !simulation || !simulation.proposed_version_id) return { error: "Simulation not found" };
  const proposedVersionId = simulation.proposed_version_id;
  if (!isSimulationAwaitingDecision(simulation.status)) {
    return { error: "This simulation is no longer awaiting a decision" };
  }

  const { data: proposedVersion, error: proposedFetchError } = await supabase
    .from("plan_versions")
    .select("id, department_id, status, based_on_version_id")
    .eq("id", proposedVersionId)
    .eq("department_id", departmentId)
    .maybeSingle();
  if (proposedFetchError || !proposedVersion) return { error: "The proposed timetable does not belong to your department" };
  if (proposedVersion.status !== "proposed") return { error: "This timetable proposal has already been processed" };
  if (!hasValidProposalLineage(proposedVersion.based_on_version_id, simulation.base_version_id)) {
    return { error: "The proposal lineage is inconsistent. It cannot be published safely." };
  }

  // Never publish a proposal built against an older official plan. A newer
  // published plan (or the initial draft before first publication) wins.
  const { data: latestPublished, error: publishedError } = await supabase
    .from("plan_versions")
    .select("id")
    .eq("department_id", departmentId)
    .eq("status", "published")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (publishedError) return { error: "Could not verify the current published timetable" };

  let currentBase = latestPublished;
  if (!currentBase) {
    const { data: latestDraft, error: draftError } = await supabase
      .from("plan_versions")
      .select("id")
      .eq("department_id", departmentId)
      .eq("status", "draft")
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (draftError) return { error: "Could not verify the current draft timetable" };
    currentBase = latestDraft;
  }
  if (!isCurrentBaseVersion(simulation.base_version_id, currentBase?.id ?? null)) {
    return { error: "This proposal is based on an older timetable. Run a new simulation against the latest version before publishing." };
  }

  // Compare-and-set makes approval single-use: concurrent clicks cannot
  // publish the same proposal twice or overwrite a rejected/published plan.
  const decision = await claimProposalDecision(
    async (expectedStatus, nextStatus) => {
      const { data, error } = await supabase
        .from("plan_versions")
        .update({ status: nextStatus, approved_by: profile.id, effective_from: new Date().toISOString().slice(0, 10) })
        .eq("id", proposedVersionId)
        .eq("department_id", departmentId)
        .eq("status", expectedStatus)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    "published"
  );
  if (!decision.success) return { error: decision.error };

  const admin = createServiceRoleClient();
  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "plan.approved",
    entity_type: "plan_versions",
    entity_id: simulation.proposed_version_id,
    before: { status: "proposed" },
    after: { status: "published", simulationId },
  });

  if (simulation.request_id) {
    await supabase.from("requests").update({ status: "approved" }).eq("id", simulation.request_id).eq("status", "simulated");
  }

  const { data: affectedEntries } = await supabase
    .from("timetable_entries")
    .select("faculty_id")
    .eq("plan_version_id", simulation.proposed_version_id);
  const affectedFacultyIds = [...new Set((affectedEntries ?? []).map((e) => e.faculty_id))];
  await Promise.all(
    affectedFacultyIds.map((facultyId) =>
      notifyUser({
        userId: facultyId,
        eventType: "TIMETABLE_CHANGED",
        subject: "Your timetable has been updated",
        emailHtml: "<p>A new department timetable version has been published and includes your sessions.</p>",
        whatsappText: "Your LoadBalance timetable has been updated — check the app for details.",
        payload: { planVersionId: simulation.proposed_version_id },
      })
    )
  );

  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function rejectSimulation(simulationId: string) {
  const auth = await requireHod();
  if (!auth.ok) return { error: auth.error };
  const { profile, departmentId } = auth;

  const supabase = await createClient();
  const { data: simulation, error: fetchError } = await supabase
    .from("simulations")
    .select("id, status, base_version_id, proposed_version_id, request_id")
    .eq("id", simulationId)
    .single();
  if (fetchError || !simulation || !simulation.proposed_version_id) return { error: "Simulation not found" };
  const proposedVersionId = simulation.proposed_version_id;
  if (!isSimulationAwaitingDecision(simulation.status)) {
    return { error: "This simulation is no longer awaiting a decision" };
  }

  const decision = await claimProposalDecision(
    async (expectedStatus, nextStatus) => {
      const { data, error } = await supabase
        .from("plan_versions")
        .update({ status: nextStatus })
        .eq("id", proposedVersionId)
        .eq("department_id", departmentId)
        .eq("status", expectedStatus)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    "rejected"
  );
  if (!decision.success) return { error: decision.error };

  await supabase.from("simulations").update({ status: "rejected" }).eq("id", simulationId);
  if (simulation.request_id) {
    await supabase.from("requests").update({ status: "rejected" }).eq("id", simulation.request_id).eq("status", "simulated");
  }

  const admin = createServiceRoleClient();
  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "plan.rejected",
    entity_type: "plan_versions",
    entity_id: simulation.proposed_version_id,
    before: { status: "proposed" },
    after: { status: "rejected", simulationId },
  });

  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  return { success: true };
}

export interface SimulationSummary {
  id: string;
  status: "pending" | "valid" | "exception_required" | "rejected";
  proposedVersionNumber: number | null;
  proposedVersionStatus: string | null;
  extraHoursSummary: Record<string, number> | null;
  createdAt: string;
}

export async function getLatestSimulation(departmentId: string): Promise<SimulationSummary | null> {
  const supabase = await createClient();
  const { data: baseVersions } = await supabase.from("plan_versions").select("id").eq("department_id", departmentId);
  const versionIds = (baseVersions ?? []).map((v) => v.id);
  if (versionIds.length === 0) return null;

  const { data: simulation } = await supabase
    .from("simulations")
    .select("*")
    .in("base_version_id", versionIds)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!simulation) return null;

  const { data: proposedVersion } = simulation.proposed_version_id
    ? await supabase.from("plan_versions").select("version_number, status").eq("id", simulation.proposed_version_id).single()
    : { data: null };

  return {
    id: simulation.id,
    status: simulation.status,
    proposedVersionNumber: proposedVersion?.version_number ?? null,
    proposedVersionStatus: proposedVersion?.status ?? null,
    extraHoursSummary: (simulation.extra_hours_summary as Record<string, number> | null) ?? null,
    createdAt: simulation.created_at,
  };
}
