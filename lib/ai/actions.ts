"use server";

import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { analyzeLeaveRequest } from "@/lib/ai/hodDecisionAssistant";
import { getPublishedPlanVersion, getFacultyWorkload } from "@/lib/workload/calculate";
import { daysOfWeekBetween } from "@/lib/scheduling/dateUtils";

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export async function runHodAnalysisForLeaveRequest(requestId: string) {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "hod" && profile.role !== "admin")) {
    return { error: "Only an HOD can run this analysis" };
  }
  if (!profile.department_id) return { error: "Your account isn't linked to a department yet" };

  const supabase = await createClient();
  const { data: request } = await supabase.from("requests").select("requester_id").eq("id", requestId).single();
  if (!request) return { error: "Request not found" };

  const { data: leave } = await supabase.from("leave_requests").select("*").eq("request_id", requestId).single();
  if (!leave) return { error: "This isn't a leave request" };

  const { data: faculty } = await supabase.from("profiles").select("full_name").eq("id", request.requester_id).single();
  if (!faculty) return { error: "Requester profile not found" };

  const planVersion = await getPublishedPlanVersion(supabase, profile.department_id);
  const affectedDays = daysOfWeekBetween(leave.start_date, leave.end_date);

  let affectedSessions: { courseName: string; sectionName: string; dayOfWeek: number; time: string }[] = [];
  let possibleSubstitutes: { name: string; currentWeeklyHours: number; weeklyCap: number | null }[] = [];

  if (planVersion) {
    const { data: entries } = await supabase
      .from("timetable_entries")
      .select("course_id, section_id, time_slot_id")
      .eq("plan_version_id", planVersion.id)
      .eq("faculty_id", request.requester_id);

    const relevantEntries = [];
    for (const entry of entries ?? []) {
      const { data: slot } = await supabase.from("time_slots").select("day_of_week, start_time").eq("id", entry.time_slot_id).single();
      if (slot && affectedDays.has(slot.day_of_week)) relevantEntries.push({ ...entry, slot });
    }

    const courseIds = [...new Set(relevantEntries.map((e) => e.course_id))];
    const sectionIds = [...new Set(relevantEntries.map((e) => e.section_id))];
    const [{ data: courses }, { data: sections }] = await Promise.all([
      supabase.from("courses").select("id, name").in("id", courseIds.length ? courseIds : [""]),
      supabase.from("sections").select("id, name").in("id", sectionIds.length ? sectionIds : [""]),
    ]);
    const courseById = new Map((courses ?? []).map((c) => [c.id, c.name]));
    const sectionById = new Map((sections ?? []).map((s) => [s.id, s.name]));

    affectedSessions = relevantEntries.map((e) => ({
      courseName: courseById.get(e.course_id) ?? "Unknown course",
      sectionName: sectionById.get(e.section_id) ?? "Unknown section",
      dayOfWeek: e.slot.day_of_week,
      time: `${DAY_NAMES[e.slot.day_of_week]} ${e.slot.start_time}`,
    }));

    // Possible substitutes: other faculty qualified for any of the same
    // (course, section) pairs the person on leave was teaching.
    if (courseIds.length && sectionIds.length) {
      const { data: qualified } = await supabase
        .from("faculty_courses")
        .select("faculty_id")
        .in("course_id", courseIds)
        .in("section_id", sectionIds)
        .eq("is_qualified", true)
        .neq("faculty_id", request.requester_id);

      const substituteIds = [...new Set((qualified ?? []).map((q) => q.faculty_id))];
      possibleSubstitutes = (
        await Promise.all(
          substituteIds.map(async (id) => {
            const workload = await getFacultyWorkload(supabase, id, profile.department_id!);
            const { data: subProfile } = await supabase.from("profiles").select("full_name").eq("id", id).single();
            return {
              name: subProfile?.full_name ?? "Unknown",
              currentWeeklyHours: workload?.weeklyHours ?? 0,
              weeklyCap: workload?.limitHours ?? null,
            };
          })
        )
      );
    }
  }

  const result = await analyzeLeaveRequest({
    facultyName: faculty.full_name,
    startDate: leave.start_date,
    endDate: leave.end_date,
    mandatory: leave.mandatory,
    reason: leave.reason,
    affectedSessions,
    possibleSubstitutes,
  });

  // Log the conversation regardless of outcome — an audit trail of what
  // the AI was asked and what it returned (or failed to return), per the
  // spec's AIConversation entity, using the service-role client since this
  // is a system-initiated log write.
  const admin = createServiceRoleClient();
  await admin.from("ai_conversations").insert({
    user_id: profile.id,
    role_context: "hod_assistant",
    messages: [{ requestId, result }],
  });

  return result;
}
