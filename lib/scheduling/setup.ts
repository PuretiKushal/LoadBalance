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
