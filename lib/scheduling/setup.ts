"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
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
  semester: z.coerce.number().int().positive(),
  academicYear: z.string().min(1, "Academic year is required"),
});

export async function createSection(formData: FormData) {
  const auth = await requireHodDepartment();
  if (!auth.ok) return { error: auth.error };

  const parsed = sectionSchema.safeParse({
    name: formData.get("name"),
    branch: formData.get("branch"),
    semester: formData.get("semester"),
    academicYear: formData.get("academicYear"),
  });
  if (!parsed.success) return { error: parsed.error.errors[0].message };

  const supabase = createClient();
  const { error } = await supabase.from("sections").insert({
    department_id: auth.departmentId,
    name: parsed.data.name,
    branch: parsed.data.branch,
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
  if (!parsed.success) return { error: parsed.error.errors[0].message };

  const supabase = createClient();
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
  if (!parsed.success) return { error: parsed.error.errors[0].message };
  const { days, periodsPerDay, periodMinutes, startHour } = parsed.data;

  const rows: { day_of_week: number; start_time: string; end_time: string; slot_type: "regular" }[] = [];
  for (let day = 1; day <= days; day++) {
    for (let period = 0; period < periodsPerDay; period++) {
      const startMinutesTotal = startHour * 60 + period * periodMinutes;
      const endMinutesTotal = startMinutesTotal + periodMinutes;
      const fmt = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00`;
      rows.push({ day_of_week: day, start_time: fmt(startMinutesTotal), end_time: fmt(endMinutesTotal), slot_type: "regular" });
    }
  }

  const supabase = createClient();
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

  const supabase = createClient();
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

  const supabase = createClient();
  // A faculty member coordinates exactly one section at a time in this
  // model — spec 5's "dual dashboard" is about a faculty member having
  // BOTH a teaching view and a coordinator view simultaneously, not about
  // coordinating multiple sections at once.
  const { error } = await supabase
    .from("profiles")
    .update({ is_coordinator: true, coordinator_section_id: parsed.data.sectionId })
    .eq("id", parsed.data.facultyId)
    .eq("department_id", auth.departmentId);
  if (error) return { error: error.message };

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
  const supabase = createClient();

  const [{ data: sections }, { data: courses }, { data: timeSlots }, { data: qualifications }, { data: faculty }] =
    await Promise.all([
      supabase.from("sections").select("id, name, branch, semester").eq("department_id", departmentId),
      supabase.from("courses").select("id, code, name, type, required_hours, qualification_notes").eq("department_id", departmentId),
      supabase.from("time_slots").select("id", { count: "exact" }),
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
