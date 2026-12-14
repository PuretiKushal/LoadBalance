"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";

export interface SimulationReview {
  baseVersion: number;
  proposedVersion: number;
  changes: Array<{
    key: string;
    section: string;
    course: string;
    faculty: string;
    day: string;
    time: string;
    changed: boolean;
  }>;
  previous: Array<{
    key: string;
    section: string;
    course: string;
    faculty: string;
    day: string;
    time: string;
  }>;
  workload: Array<{ faculty: string; before: number; after: number; cap: number | null }>;
  exceptions: Array<{ faculty: string; extraHours: number }>;
}

const days = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export async function getSimulationReview(simulationId: string): Promise<SimulationReview | null> {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "hod" && profile.role !== "admin") || !profile.department_id) return null;

  const supabase = await createClient();
  const { data: simulation } = await supabase
    .from("simulations")
    .select("base_version_id, proposed_version_id, extra_hours_summary")
    .eq("id", simulationId)
    .maybeSingle();
  if (!simulation?.proposed_version_id) return null;

  const [{ data: base }, { data: proposed }, { data: oldEntries }, { data: newEntries }] = await Promise.all([
    supabase.from("plan_versions").select("id, version_number, department_id").eq("id", simulation.base_version_id).maybeSingle(),
    supabase.from("plan_versions").select("id, version_number, department_id").eq("id", simulation.proposed_version_id).maybeSingle(),
    supabase.from("timetable_entries").select("section_id, course_id, faculty_id, time_slot_id").eq("plan_version_id", simulation.base_version_id),
    supabase.from("timetable_entries").select("section_id, course_id, faculty_id, time_slot_id").eq("plan_version_id", simulation.proposed_version_id),
  ]);
  if (!base || !proposed || base.department_id !== profile.department_id || proposed.department_id !== profile.department_id) return null;

  const allEntries = [...(oldEntries ?? []), ...(newEntries ?? [])];
  const ids = <T,>(values: T[]) => [...new Set(values)];
  const sectionIds = ids(allEntries.map((e) => e.section_id));
  const courseIds = ids(allEntries.map((e) => e.course_id));
  const facultyIds = ids(allEntries.map((e) => e.faculty_id));
  const slotIds = ids(allEntries.map((e) => e.time_slot_id));

  const [{ data: sections }, { data: courses }, { data: faculty }, { data: slots }, { data: oldWork }, { data: newWork }, { data: limits }] = await Promise.all([
    supabase.from("sections").select("id, name").in("id", sectionIds),
    supabase.from("courses").select("id, code, name, required_hours").in("id", courseIds),
    supabase.from("profiles").select("id, full_name, designation").in("id", facultyIds),
    supabase.from("time_slots").select("id, day_of_week, start_time, end_time").in("id", slotIds),
    supabase.from("workload_entries").select("faculty_id, weekly_hours").eq("plan_version_id", simulation.base_version_id),
    supabase.from("workload_entries").select("faculty_id, weekly_hours").eq("plan_version_id", simulation.proposed_version_id),
    supabase.from("workload_limits").select("designation, weekly_hours"),
  ]);

  const sectionMap = new Map((sections ?? []).map((x) => [x.id, x.name]));
  const courseMap = new Map((courses ?? []).map((x) => [x.id, x]));
  const facultyMap = new Map((faculty ?? []).map((x) => [x.id, x.full_name]));
  const slotMap = new Map((slots ?? []).map((x) => [x.id, x]));
  const format = (entry: (typeof allEntries)[number]) => {
    const slot = slotMap.get(entry.time_slot_id);
    const course = courseMap.get(entry.course_id);
    return {
      key: [entry.section_id, entry.course_id, entry.time_slot_id, entry.faculty_id].join(":"),
      section: sectionMap.get(entry.section_id) ?? "Unknown section",
      course: course ? `${course.code} — ${course.name}` : "Unknown course",
      faculty: facultyMap.get(entry.faculty_id) ?? "Unknown faculty",
      day: slot ? days[slot.day_of_week] : "Unknown day",
      time: slot ? `${String(slot.start_time).slice(0, 5)}–${String(slot.end_time).slice(0, 5)}` : "Unknown time",
    };
  };
  const previous = (oldEntries ?? []).map(format);
  const oldKeys = new Set(previous.map((x) => x.key));
  const changes = (newEntries ?? []).map((entry) => ({ ...format(entry), changed: !oldKeys.has(format(entry).key) }));

  const sumHours = (rows: { faculty_id: string; weekly_hours: number }[] | null) => {
    const totals = new Map<string, number>();
    for (const row of rows ?? []) totals.set(row.faculty_id, (totals.get(row.faculty_id) ?? 0) + Number(row.weekly_hours));
    return totals;
  };
  const before = sumHours(oldWork);
  const after = sumHours(newWork);
  const workload = ids([...before.keys(), ...after.keys()]).map((id) => {
    const designation = (faculty ?? []).find((person) => person.id === id)?.designation;
    const cap = (limits ?? []).find((limit) => limit.designation === designation)?.weekly_hours;
    return {
      faculty: facultyMap.get(id) ?? "Unknown faculty",
      before: before.get(id) ?? 0,
      after: after.get(id) ?? 0,
      cap: cap == null ? null : Number(cap),
    };
  }).sort((a, b) => a.faculty.localeCompare(b.faculty));

  const rawExceptions = (simulation.extra_hours_summary ?? {}) as Record<string, number>;
  const exceptions = Object.entries(rawExceptions).map(([id, extraHours]) => ({
    faculty: facultyMap.get(id) ?? "Faculty member",
    extraHours: Number(extraHours),
  }));

  return {
    baseVersion: base.version_number,
    proposedVersion: proposed.version_number,
    changes,
    previous,
    workload,
    exceptions,
  };
}
