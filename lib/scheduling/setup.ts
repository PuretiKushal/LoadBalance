"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";

async function requireHodDepartment(): Promise<
  | { ok: true; profile: NonNullable<Awaited<ReturnType<typeof getCurrentProfile>>>; departmentId: string }
  | { ok: false; error: string }
> {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "hod" && profile.role !== "admin")) {
    return { ok: false, error: "Only an HOD can manage department setup" };
  }
  if (!profile.department_id) {
    return { ok: false, error: "Your account isn't linked to a department yet" };
  }
  return { ok: true, profile, departmentId: profile.department_id };
}

const sectionSchema = z.object({
  name: z.string().min(1, "Section name is required"),
  branch: z.string().min(1, "Branch is required"),
  year: z.coerce.number().int().min(1).max(4),
  semester: z.coerce.number().int().positive(),
  academicYear: z.string().min(1, "Academic year is required"),
});

export async function createSection(formData: FormData) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = sectionSchema.safeParse({
    name: formData.get("name"),
    branch: formData.get("branch"),
    year: formData.get("year"),
    semester: formData.get("semester"),
    academicYear: formData.get("academicYear"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("sections").insert({
    department_id: auth.departmentId,
    name: parsed.data.name,
    branch: parsed.data.branch,
    year: parsed.data.year,
    semester: parsed.data.semester,
    academic_year: parsed.data.academicYear,
  });
  if (error) return { error: error.message };

  revalidatePath("/schedule");
  return { success: true };
}

const courseSchema = z.object({
  code: z.string().min(1, "Course code is required"),
  name: z.string().min(1, "Course name is required"),
  type: z.enum(["theory", "lab"]),
  requiredHours: z.coerce.number().positive("Required hours must be positive"),
  sessionsPerWeek: z.coerce.number().int().positive("Sessions per week must be a positive whole number"),
});

export async function createCourse(formData: FormData) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = courseSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    type: formData.get("type"),
    requiredHours: formData.get("requiredHours"),
    sessionsPerWeek: formData.get("sessionsPerWeek"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  // required_hours stores hours PER SESSION (matches solver's hours_per_session);
  // sessions_per_week is derived at simulation time by dividing total weekly
  // hours by this — storing both directly here avoids that ambiguity.
  const { error } = await supabase.from("courses").insert({
    department_id: auth.departmentId,
    code: parsed.data.code,
    name: parsed.data.name,
    type: parsed.data.type,
    required_hours: parsed.data.requiredHours,
    qualification_notes: `sessions_per_week:${parsed.data.sessionsPerWeek}`,
  });
  if (error) return { error: error.message };

  revalidatePath("/schedule");
  return { success: true };
}

const bulkCourseRowSchema = z.object({
  code: z.string().min(1, "Course code is required"),
  name: z.string().min(1, "Course name is required"),
  type: z.enum(["theory", "lab"]).default("theory"),
  requiredHours: z.coerce.number().positive(),
  sessionsPerWeek: z.coerce.number().int().positive(),
});
const bulkCourseSchema = z.object({ courses: z.array(bulkCourseRowSchema).min(1) });

/**
 * Lets the HOD skip the AI step entirely for data they've already got in a
 * clean format: one course per line, comma-separated
 * "code, name, type, hours/session, sessions/week" (type optional, defaults
 * to theory). No network call, no cost, instant — the AI path below is only
 * for text that ISN'T already this tidy.
 */
export async function parseCoursesAsCsv(rawText: string) {
  const lines = rawText.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Paste at least one course line" };

  const courses = lines.map((line) => {
    const cols = line.split(",").map((c) => c.trim());
    return {
      code: cols[0] ?? "",
      name: cols[1] ?? "",
      type: (cols[2]?.toLowerCase() === "lab" ? "lab" : "theory") as "theory" | "lab",
      requiredHours: Number(cols[3]) || 1,
      sessionsPerWeek: Number(cols[4]) || 3,
    };
  });

  const parsed = bulkCourseSchema.safeParse({ courses });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return { success: true as const, courses: parsed.data.courses };
}

/**
 * The AI path: for anything NOT already in that clean CSV shape — copied
 * from an email, an old timetable PDF, a messy spreadsheet dump. Auth-gated
 * the same as every other HOD-only action here, even though the AI call
 * itself doesn't touch the database — this still costs a Groq call and
 * shouldn't be reachable by non-HOD sessions.
 */
export async function parseCoursesWithAiAction(rawText: string) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };
  if (!rawText.trim()) return { error: "Paste some course information first" };

  const { parseCoursesWithAI } = await import("@/lib/ai/bulkImport");
  const result = await parseCoursesWithAI(rawText);
  if (!result.ok) return { error: result.error };
  return { success: true as const, courses: result.data.courses };
}

/**
 * The actual insert, shared by both parsing paths above — neither path
 * writes to the database directly; the HOD always reviews/edits the parsed
 * rows in the UI first, and THIS is what runs once they confirm. Same
 * required_hours/qualification_notes encoding as the single-course form.
 */
export async function bulkCreateCourses(rows: unknown) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = bulkCourseSchema.safeParse({ courses: rows });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data.courses.length === 0) return { error: "No courses to add" };

  const supabase = await createClient();
  const { error } = await supabase.from("courses").insert(
    parsed.data.courses.map((c) => ({
      department_id: auth.departmentId,
      code: c.code,
      name: c.name,
      type: c.type,
      required_hours: c.requiredHours,
      qualification_notes: `sessions_per_week:${c.sessionsPerWeek}`,
    }))
  );
  if (error) return { error: error.message };

  revalidatePath("/schedule");
  return { success: true as const, count: parsed.data.courses.length };
}

/**
 * Bulk-generates a standard Mon–Sat, N-periods-a-day grid in one action
 * instead of making the HOD click "add slot" dozens of times — this is a
 * one-time setup step per department, not a recurring one.
 */
const timeSlotGridSchema = z.object({
  days: z.coerce.number().int().min(1).max(7),
  periodsPerDay: z.coerce.number().int().min(1).max(12),
  periodMinutes: z.coerce.number().int().positive(),
  startHour: z.coerce.number().int().min(0).max(23),
});

export async function generateStandardTimeSlots(formData: FormData) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = timeSlotGridSchema.safeParse({
    days: formData.get("days"),
    periodsPerDay: formData.get("periodsPerDay"),
    periodMinutes: formData.get("periodMinutes"),
    startHour: formData.get("startHour"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { days, periodsPerDay, periodMinutes, startHour } = parsed.data;

  const rows: { department_id: string; day_of_week: number; start_time: string; end_time: string; slot_type: "regular" }[] = [];
  for (let day = 1; day <= days; day++) {
    for (let period = 0; period < periodsPerDay; period++) {
      const startMinutesTotal = startHour * 60 + period * periodMinutes;
      const endMinutesTotal = startMinutesTotal + periodMinutes;
      const fmt = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00`;
      rows.push({ department_id: auth.departmentId, day_of_week: day, start_time: fmt(startMinutesTotal), end_time: fmt(endMinutesTotal), slot_type: "regular" });
    }
  }

  const supabase = await createClient();

  // Generating the grid is a one-time setup action. Inserting another
  // identical grid would create overlapping slots and make optimization
  // misleading, so block duplicates until an explicit editor/reset flow
  // exists.
  const { count, error: countError } = await supabase
    .from("time_slots")
    .select("id", { count: "exact", head: true })
    .eq("department_id", auth.departmentId);

  if (countError) return { error: "Could not check the existing time-slot grid. Please try again." };
  if ((count ?? 0) > 0) {
    return { error: "A time-slot grid already exists. Editing or replacing it isn't available yet, so no additional slots were added." };
  }

  const { error } = await supabase.from("time_slots").insert(rows);
  if (error) return { error: error.message };

  revalidatePath("/schedule");
  return { success: true, count: rows.length };
}

const qualifySchema = z.object({
  facultyId: z.string().min(1),
  courseId: z.string().min(1),
  sectionId: z.string().min(1),
});

export async function qualifyFacultyForCourse(formData: FormData) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = qualifySchema.safeParse({
    facultyId: formData.get("facultyId"),
    courseId: formData.get("courseId"),
    sectionId: formData.get("sectionId"),
  });
  if (!parsed.success) return { error: "Select a faculty member, course, and section" };

  const supabase = await createClient();
  const { error } = await supabase.from("faculty_courses").insert({
    faculty_id: parsed.data.facultyId,
    course_id: parsed.data.courseId,
    section_id: parsed.data.sectionId,
    is_qualified: true,
    is_active_assignment: true,
  });
  if (error) return { error: error.message };

  revalidatePath("/schedule");
  return { success: true };
}

const bulkQualifySchema = z.object({
  sectionId: z.string().min(1),
  pairs: z.array(z.object({ facultyId: z.string().min(1), courseId: z.string().min(1) })).min(1),
});

/**
 * One section at a time, multiple faculty/course cells at once — e.g. "for
 * Section III AI-A, Dr. Smith teaches Data Structures and OS, Prof. Jones
 * teaches Databases" all saved in one click instead of one qualify-form
 * submission per pairing. Upsert with ignoreDuplicates so re-saving a grid
 * that already has some cells checked never errors on the unique
 * (faculty_id, course_id, section_id) constraint — it just adds what's new.
 */
export async function bulkQualifyFaculty(input: unknown) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = bulkQualifySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("faculty_courses").upsert(
    parsed.data.pairs.map((p) => ({
      faculty_id: p.facultyId,
      course_id: p.courseId,
      section_id: parsed.data.sectionId,
      is_qualified: true,
      is_active_assignment: true,
    })),
    { onConflict: "faculty_id,course_id,section_id", ignoreDuplicates: true }
  );
  if (error) return { error: error.message };

  revalidatePath("/schedule");
  return { success: true as const, count: parsed.data.pairs.length };
}

const assignCoordinatorSchema = z.object({
  facultyId: z.string().min(1),
  sectionId: z.string().min(1),
});

export async function assignCoordinator(formData: FormData) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = assignCoordinatorSchema.safeParse({
    facultyId: formData.get("facultyId"),
    sectionId: formData.get("sectionId"),
  });
  if (!parsed.success) return { error: "Select a faculty member and section" };

  // Validate both records in the caller's department before using the
  // server-only service role for this privileged profile-field update.
  const admin = createServiceRoleClient();
  const [{ data: faculty }, { data: section }] = await Promise.all([
    admin.from("profiles").select("id, role, department_id").eq("id", parsed.data.facultyId).maybeSingle(),
    admin.from("sections").select("id, department_id").eq("id", parsed.data.sectionId).maybeSingle(),
  ]);
  if (!faculty || faculty.role !== "faculty" || faculty.department_id !== auth.departmentId) {
    return { error: "Select a faculty member from your department" };
  }
  if (!section || section.department_id !== auth.departmentId) {
    return { error: "Select a section from your department" };
  }

  // This field is privileged and intentionally cannot be changed through
  // the ordinary authenticated profiles UPDATE policy.
  const { data: updated, error } = await admin
    .from("profiles")
    .update({ is_coordinator: true, coordinator_section_id: parsed.data.sectionId })
    .eq("id", parsed.data.facultyId)
    .eq("department_id", auth.departmentId)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!updated) return { error: "Faculty coordinator assignment was not applied" };

  revalidatePath("/schedule");
  return { success: true };
}

export interface DepartmentSetupSummary {
  sections: { id: string; name: string; branch: string; semester: number }[];
  courses: { id: string; code: string; name: string; type: string; requiredHours: number; sessionsPerWeek: number }[];
  timeSlotCount: number;
  qualifications: { id: string; facultyName: string; courseCode: string; sectionName: string }[];
  facultyList: { id: string; fullName: string; designation: string | null }[];
  coordinators: { facultyId: string; facultyName: string; sectionName: string }[];
}

export async function getDepartmentSetupSummary(departmentId: string): Promise<DepartmentSetupSummary> {
  const supabase = await createClient();

  const [{ data: sections }, { data: courses }, { data: timeSlots }, { data: qualifications }, { data: faculty }] =
    await Promise.all([
      supabase.from("sections").select("id, name, branch, semester").eq("department_id", departmentId),
      supabase.from("courses").select("id, code, name, type, required_hours, qualification_notes").eq("department_id", departmentId),
      supabase.from("time_slots").select("id", { count: "exact" }).eq("department_id", departmentId),
      supabase.from("faculty_courses").select("id, faculty_id, course_id, section_id"),
      supabase
        .from("profiles")
        .select("id, full_name, designation, is_coordinator, coordinator_section_id")
        .eq("department_id", departmentId)
        .eq("role", "faculty"),
    ]);

  const facultyById = new Map((faculty ?? []).map((f) => [f.id, f.full_name]));
  const courseById = new Map((courses ?? []).map((c) => [c.id, c]));
  const sectionById = new Map((sections ?? []).map((s) => [s.id, s.name]));

  return {
    sections: (sections ?? []).map((s) => ({ id: s.id, name: s.name, branch: s.branch, semester: s.semester })),
    courses: (courses ?? []).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      type: c.type,
      requiredHours: Number(c.required_hours),
      sessionsPerWeek: parseSessionsPerWeek(c.qualification_notes),
    })),
    timeSlotCount: (timeSlots ?? []).length,
    qualifications: (qualifications ?? []).map((q) => ({
      id: q.id,
      facultyName: facultyById.get(q.faculty_id) ?? "Unknown",
      courseCode: courseById.get(q.course_id)?.code ?? "Unknown",
      sectionName: q.section_id ? sectionById.get(q.section_id) ?? "Unknown" : "—",
    })),
    facultyList: (faculty ?? []).map((f) => ({ id: f.id, fullName: f.full_name, designation: f.designation })),
    coordinators: (faculty ?? [])
      .filter((f) => f.is_coordinator && f.coordinator_section_id)
      .map((f) => ({
        facultyId: f.id,
        facultyName: f.full_name,
        sectionName: sectionById.get(f.coordinator_section_id!) ?? "Unknown",
      })),
  };
}

function parseSessionsPerWeek(notes: string | null): number {
  const match = notes?.match(/sessions_per_week:(\d+)/);
  return match ? parseInt(match[1], 10) : 1;
}



const timetableImportRowSchema = z.object({
  section: z.string().trim().min(1),
  course: z.string().trim().min(1),
  faculty: z.string().trim().min(1),
  day: z.string().trim().min(1),
  startTime: z.string().trim().min(1),
  endTime: z.string().trim().min(1),
  room: z.string().trim().optional().default(""),
});
const timetableImportSchema = z.array(timetableImportRowSchema).min(1).max(2000);

function normalizeImportValue(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\\s+/g, " ");
}

function parseImportDay(value: string): number | null {
  const normalized = normalizeImportValue(value);
  const aliases: Record<string, number> = {
    mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5,
    sat: 6, saturday: 6, sun: 7, sunday: 7,
  };
  if (/^[1-7]$/.test(normalized)) return Number(normalized);
  return aliases[normalized] ?? null;
}

function normalizeImportTime(value: string): string | null {
  const match = value.trim().match(/^(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*(am|pm)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  const meridiem = match[4]?.toLowerCase();
  if (minute > 59 || second > 59 || hour > (meridiem ? 12 : 23) || hour < (meridiem ? 1 : 0)) return null;
  if (meridiem === "pm" && hour !== 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}`;
}

/**
 * Imports a reviewed timetable into a new draft version. The currently
 * published version is never modified. Names/codes are resolved only inside
 * the caller's department; ambiguous and conflicting rows are rejected.
 */
export async function importTimetableRows(input: unknown, dryRun = false) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = timetableImportSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid timetable rows" };

  const supabase = await createClient();
  const [{ data: sections }, { data: courses }, { data: faculty }, { data: slots }, { data: rooms }, { data: latest }, { data: published }] =
    await Promise.all([
      supabase.from("sections").select("id, name").eq("department_id", auth.departmentId),
      supabase.from("courses").select("id, code, name, required_hours").eq("department_id", auth.departmentId),
      supabase.from("profiles").select("id, full_name, email").eq("department_id", auth.departmentId).eq("role", "faculty"),
      supabase.from("time_slots").select("id, day_of_week, start_time, end_time, slot_type").eq("department_id", auth.departmentId),
      supabase.from("rooms").select("id, name").eq("department_id", auth.departmentId),
      supabase.from("plan_versions").select("version_number").eq("department_id", auth.departmentId).order("version_number", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("plan_versions").select("id, version_number").eq("department_id", auth.departmentId).eq("status", "published").order("version_number", { ascending: false }).limit(1).maybeSingle(),
    ]);

  const indexBy = <T extends { id: string }>(items: T[], key: (item: T) => string) => {
    const map = new Map<string, T[]>();
    for (const item of items) {
      const normalized = normalizeImportValue(key(item));
      map.set(normalized, [...(map.get(normalized) ?? []), item]);
    }
    return map;
  };
  const sectionIndex = indexBy(sections ?? [], (x) => x.name);
  const courseIndex = indexBy(courses ?? [], (x) => x.code);
  const courseNameIndex = indexBy(courses ?? [], (x) => x.name);
  const facultyIndex = indexBy(faculty ?? [], (x) => x.full_name);
  const emailIndex = indexBy(faculty ?? [], (x) => x.email);
  const roomIndex = indexBy(rooms ?? [], (x) => x.name);
  const slotIndex = new Map((slots ?? []).map((slot) => [
    `${slot.day_of_week}|${String(slot.start_time).slice(0, 5)}|${String(slot.end_time).slice(0, 5)}`,
    slot,
  ]));

  const issues: string[] = [];
  const resolved: { section_id: string; course_id: string; faculty_id: string; time_slot_id: string; room_id: string | null; weekly_hours: number }[] = [];
  const sectionSlotKeys = new Set<string>();
  const facultySlotKeys = new Set<string>();
  const roomSlotKeys = new Set<string>();

  const resolveOne = <T,>(index: Map<string, T[]>, value: string, label: string, line: number): T | null => {
    const matches = index.get(normalizeImportValue(value)) ?? [];
    if (matches.length !== 1) {
      issues.push(`Row ${line}: ${matches.length === 0 ? "Unknown" : "Ambiguous"} ${label} "${value}"`);
      return null;
    }
    return matches[0];
  };

  parsed.data.forEach((row, index) => {
    const line = index + 2;
    const section = resolveOne(sectionIndex, row.section, "section", line);
    const courseMatches = courseIndex.get(normalizeImportValue(row.course)) ?? courseNameIndex.get(normalizeImportValue(row.course)) ?? [];
    const course = courseMatches.length === 1 ? courseMatches[0] : null;
    if (!course) issues.push(`Row ${line}: ${courseMatches.length === 0 ? "Unknown" : "Ambiguous"} course "${row.course}" (use its code or exact name)`);
    const facultyMatches = facultyIndex.get(normalizeImportValue(row.faculty)) ?? emailIndex.get(normalizeImportValue(row.faculty)) ?? [];
    const member = facultyMatches.length === 1 ? facultyMatches[0] : null;
    if (!member) issues.push(`Row ${line}: ${facultyMatches.length === 0 ? "Unknown" : "Ambiguous"} faculty "${row.faculty}" (use their name or email)`);
    const day = parseImportDay(row.day);
    const start = normalizeImportTime(row.startTime);
    const end = normalizeImportTime(row.endTime);
    if (!day) issues.push(`Row ${line}: Invalid day "${row.day}"`);
    if (!start || !end || start >= end) issues.push(`Row ${line}: Invalid time range "${row.startTime}–${row.endTime}"`);
    const slot = day && start && end ? slotIndex.get(`${day}|${start.slice(0, 5)}|${end.slice(0, 5)}`) : null;
    if (day && start && end && !slot) issues.push(`Row ${line}: No matching department time slot for ${row.day} ${row.startTime}–${row.endTime}`);
    if (slot?.slot_type === "break") issues.push(`Row ${line}: ${row.day} ${row.startTime}–${row.endTime} is marked as a break, not a teaching period`);
    let roomId: string | null = null;
    if (row.room) {
      const room = resolveOne(roomIndex, row.room, "room", line);
      roomId = room?.id ?? null;
    }
    if (!section || !course || !member || !slot) return;

    const sectionSlot = `${section.id}|${slot.id}`;
    const facultySlot = `${member.id}|${slot.id}`;
    if (sectionSlotKeys.has(sectionSlot)) issues.push(`Row ${line}: Section "${section.name}" has more than one class in this time slot`);
    if (facultySlotKeys.has(facultySlot)) issues.push(`Row ${line}: Faculty "${member.full_name}" is assigned to overlapping classes`);
    const roomSlot = roomId ? roomId + "|" + slot.id : null;
    if (roomSlot && roomSlotKeys.has(roomSlot)) issues.push("Row " + line + ": Room \"" + row.room + "\" is assigned to more than one class in this time slot");
    sectionSlotKeys.add(sectionSlot);
    facultySlotKeys.add(facultySlot);
    if (roomSlot) roomSlotKeys.add(roomSlot);
    resolved.push({
      section_id: section.id,
      course_id: course.id,
      faculty_id: member.id,
      time_slot_id: slot.id,
      room_id: roomId,
      weekly_hours: Number(course.required_hours),
    });
  });

  if (issues.length) return { error: `Import blocked by ${issues.length} issue(s):\\n${issues.slice(0, 30).join("\\n")}${issues.length > 30 ? "\\n…and more. Fix the source file and try again." : ""}` };
  if (resolved.length !== parsed.data.length) return { error: "Some rows could not be resolved. Nothing was imported." };

  if (dryRun) return { success: true as const, count: resolved.length, versionNumber: null };

  let baseVersionId = published?.id ?? null;
  let nextVersionNumber = (latest?.version_number ?? 0) + 1;
  if (!baseVersionId) {
    const { data: baseVersion, error: baseError } = await supabase.from("plan_versions").insert({
      department_id: auth.departmentId,
      version_number: nextVersionNumber,
      status: "draft",
      based_on_version_id: null,
    }).select("id").single();
    if (baseError || !baseVersion) return { error: baseError?.message ?? "Could not create a baseline timetable version" };
    baseVersionId = baseVersion.id;
    nextVersionNumber++;
  }

  const { data: version, error: versionError } = await supabase.from("plan_versions").insert({
    department_id: auth.departmentId,
    version_number: nextVersionNumber,
    status: "proposed",
    based_on_version_id: baseVersionId,
  }).select("id").single();
  if (versionError || !version) return { error: versionError?.message ?? "Could not create a proposed timetable version" };

  const { error: entryError } = await supabase.from("timetable_entries").insert(resolved.map((row) => ({
    plan_version_id: version.id,
    section_id: row.section_id,
    course_id: row.course_id,
    faculty_id: row.faculty_id,
    time_slot_id: row.time_slot_id,
    room_id: row.room_id,
  })));
  if (entryError) {
    await supabase.from("plan_versions").delete().eq("id", version.id);
    return { error: `Timetable rows were not imported: ${entryError.message}` };
  }

  const qualifications = [...new Map(resolved.map((row) => [
    `${row.faculty_id}|${row.course_id}|${row.section_id}`,
    { faculty_id: row.faculty_id, course_id: row.course_id, section_id: row.section_id, is_qualified: true, is_active_assignment: true },
  ])).values()];
  const { error: qualificationError } = await supabase.from("faculty_courses").upsert(qualifications, {
    onConflict: "faculty_id,course_id,section_id",
    ignoreDuplicates: true,
  });
  if (qualificationError) {
    await supabase.from("plan_versions").delete().eq("id", version.id);
    return { error: `Could not save faculty-course qualifications: ${qualificationError.message}` };
  }

  const { error: workloadError } = await supabase.from("workload_entries").insert(resolved.map((row) => ({
    faculty_id: row.faculty_id,
    plan_version_id: version.id,
    responsibility_type: "teaching" as const,
    weekly_hours: row.weekly_hours,
  })));
  if (workloadError) {
    await supabase.from("plan_versions").delete().eq("id", version.id);
    return { error: `Could not save workload totals: ${workloadError.message}` };
  }

  const { error: simulationError } = await supabase.from("simulations").insert({
    base_version_id: baseVersionId,
    proposed_version_id: version.id,
    status: "valid",
    conflicts: [],
    extra_hours_summary: null,
  });
  if (simulationError) {
    await supabase.from("plan_versions").delete().eq("id", version.id);
    return { error: "Could not create the review record: " + simulationError.message };
  }

  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  return { success: true as const, count: resolved.length, versionNumber: nextVersionNumber };
}
