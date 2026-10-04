import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { getPublishedPlanVersion } from "@/lib/workload/calculate";

export interface TimetableCell {
  timeSlotId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotType: "regular" | "lab" | "break";
  courseName: string | null;
  courseCode: string | null;
  facultyName: string | null;
  roomName: string | null;
}

async function hydrateEntries(
  supabase: SupabaseClient<Database>,
  entries: { time_slot_id: string; course_id: string; faculty_id: string; room_id: string | null }[]
): Promise<TimetableCell[]> {
  if (entries.length === 0) return [];

  const timeSlotIds = [...new Set(entries.map((e) => e.time_slot_id))];
  const courseIds = [...new Set(entries.map((e) => e.course_id))];
  const facultyIds = [...new Set(entries.map((e) => e.faculty_id))];
  const roomIds = [...new Set(entries.map((e) => e.room_id).filter((id): id is string => id !== null))];

  const [{ data: timeSlots }, { data: courses }, { data: faculty }, { data: rooms }] = await Promise.all([
    supabase.from("time_slots").select("id, day_of_week, start_time, end_time, slot_type").in("id", timeSlotIds),
    supabase.from("courses").select("id, code, name").in("id", courseIds),
    supabase.from("profiles").select("id, full_name").in("id", facultyIds),
    roomIds.length
      ? supabase.from("rooms").select("id, name").in("id", roomIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);

  const slotById = new Map((timeSlots ?? []).map((s) => [s.id, s]));
  const courseById = new Map((courses ?? []).map((c) => [c.id, c]));
  const facultyById = new Map((faculty ?? []).map((f) => [f.id, f]));
  const roomById = new Map((rooms ?? []).map((r) => [r.id, r]));

  return entries.map((e) => {
    const slot = slotById.get(e.time_slot_id);
    return {
      timeSlotId: e.time_slot_id,
      dayOfWeek: slot?.day_of_week ?? 0,
      startTime: slot?.start_time ?? "",
      endTime: slot?.end_time ?? "",
      slotType: slot?.slot_type ?? "regular",
      courseName: courseById.get(e.course_id)?.name ?? null,
      courseCode: courseById.get(e.course_id)?.code ?? null,
      facultyName: facultyById.get(e.faculty_id)?.full_name ?? null,
      roomName: e.room_id ? roomById.get(e.room_id)?.name ?? null : null,
    };
  });
}

/**
 * Full published timetable for a section — this is what both the HOD's
 * "Check current schedule" and the Coordinator's circulation view read
 * from (spec 7: coordinator sees the WHOLE section, not just their own
 * slots — this function makes no faculty-based filter at all).
 */
export async function getSectionTimetable(
  supabase: SupabaseClient<Database>,
  sectionId: string,
  departmentId: string
): Promise<{ planVersionNumber: number | null; cells: TimetableCell[] }> {
  const planVersion = await getPublishedPlanVersion(supabase, departmentId);
  if (!planVersion) return { planVersionNumber: null, cells: [] };

  const { data: entries, error } = await supabase
    .from("timetable_entries")
    .select("time_slot_id, course_id, faculty_id, room_id")
    .eq("plan_version_id", planVersion.id)
    .eq("section_id", sectionId);
  if (error) throw error;

  return { planVersionNumber: planVersion.version_number, cells: await hydrateEntries(supabase, entries ?? []) };
}

/**
 * A single faculty member's own periods only — this is "My Schedule" for
 * Faculty. Filtered server-side by faculty_id (also enforced by RLS at the
 * DB layer as a second line of defense — see 0002_rls.sql
 * "timetable_entries: read own, own section...").
 */
export async function getFacultyTimetable(
  supabase: SupabaseClient<Database>,
  facultyId: string,
  departmentId: string
): Promise<{ planVersionNumber: number | null; cells: TimetableCell[] }> {
  const planVersion = await getPublishedPlanVersion(supabase, departmentId);
  if (!planVersion) return { planVersionNumber: null, cells: [] };

  const { data: entries, error } = await supabase
    .from("timetable_entries")
    .select("time_slot_id, course_id, faculty_id, room_id")
    .eq("plan_version_id", planVersion.id)
    .eq("faculty_id", facultyId);
  if (error) throw error;

  return { planVersionNumber: planVersion.version_number, cells: await hydrateEntries(supabase, entries ?? []) };
}
