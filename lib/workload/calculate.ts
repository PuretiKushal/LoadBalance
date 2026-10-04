import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Designation } from "@/lib/types/database";

export type WorkloadStatus = "within" | "at_limit" | "over";

export interface FacultyWorkload {
  facultyId: string;
  fullName: string;
  designation: Designation | null;
  weeklyHours: number;
  limitHours: number | null;
  status: WorkloadStatus;
  breakdown: { responsibilityType: string; hours: number }[];
}

/**
 * Pure function — no DB access — so it's trivially unit-testable and can't
 * accidentally drift from the actual rule. This is the ONE place "what
 * counts as over/at-limit/within" is decided; nothing else should
 * reimplement this comparison.
 */
export function classifyWorkload(weeklyHours: number, limitHours: number | null): WorkloadStatus {
  if (limitHours === null) return "within"; // no designation set yet — nothing to compare against
  if (weeklyHours > limitHours) return "over";
  if (weeklyHours >= limitHours - 3) return "at_limit"; // same "within 3h of cap" band as the original prototype
  return "within";
}

/**
 * Finds the currently published plan version for a department. There
 * should be at most one 'published' plan per department at a time — the
 * versioning rules in 0001_init.sql plus the approval flow (built later)
 * are what guarantee that; this function just reads whatever it finds.
 */
export async function getPublishedPlanVersion(
  supabase: SupabaseClient<Database>,
  departmentId: string
) {
  const { data, error } = await supabase
    .from("plan_versions")
    .select("*")
    .eq("department_id", departmentId)
    .eq("status", "published")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Weekly workload for a single faculty member against the published plan.
 * Returns null if there's no published plan yet (brand-new department).
 */
export async function getFacultyWorkload(
  supabase: SupabaseClient<Database>,
  facultyId: string,
  departmentId: string
): Promise<FacultyWorkload | null> {
  const [{ data: profile, error: profileError }, planVersion] = await Promise.all([
    supabase.from("profiles").select("full_name, designation").eq("id", facultyId).single(),
    getPublishedPlanVersion(supabase, departmentId),
  ]);
  if (profileError || !profile) throw profileError ?? new Error("Faculty profile not found");
  if (!planVersion) return null;

  const [{ data: entries, error: entriesError }, { data: limitRow }] = await Promise.all([
    supabase
      .from("workload_entries")
      .select("responsibility_type, weekly_hours")
      .eq("faculty_id", facultyId)
      .eq("plan_version_id", planVersion.id),
    profile.designation
      ? supabase.from("workload_limits").select("weekly_hours").eq("designation", profile.designation).single()
      : Promise.resolve({ data: null }),
  ]);
  if (entriesError) throw entriesError;

  const breakdown = Object.entries(
    (entries ?? []).reduce<Record<string, number>>((acc, e) => {
      acc[e.responsibility_type] = (acc[e.responsibility_type] ?? 0) + Number(e.weekly_hours);
      return acc;
    }, {})
  ).map(([responsibilityType, hours]) => ({ responsibilityType, hours }));

  const weeklyHours = breakdown.reduce((sum, b) => sum + b.hours, 0);
  const limitHours = limitRow?.weekly_hours ?? null;

  return {
    facultyId,
    fullName: profile.full_name,
    designation: profile.designation,
    weeklyHours,
    limitHours,
    status: classifyWorkload(weeklyHours, limitHours),
    breakdown,
  };
}

export interface DepartmentWorkloadSummary {
  planVersionNumber: number | null;
  faculty: FacultyWorkload[];
  counts: { within: number; atLimit: number; over: number };
}

/**
 * Department-wide workload — what the HOD dashboard's stat cards and
 * donut chart render from. Mirrors the original prototype's dashboard
 * shape (over/at-limit/within counts) but computed from real rows.
 */
export async function getDepartmentWorkloadSummary(
  supabase: SupabaseClient<Database>,
  departmentId: string
): Promise<DepartmentWorkloadSummary> {
  const planVersion = await getPublishedPlanVersion(supabase, departmentId);
  if (!planVersion) {
    return { planVersionNumber: null, faculty: [], counts: { within: 0, atLimit: 0, over: 0 } };
  }

  const { data: facultyProfiles, error: facultyError } = await supabase
    .from("profiles")
    .select("id, full_name, designation")
    .eq("department_id", departmentId)
    .eq("role", "faculty");
  if (facultyError) throw facultyError;

  const { data: allEntries, error: entriesError } = await supabase
    .from("workload_entries")
    .select("faculty_id, responsibility_type, weekly_hours")
    .eq("plan_version_id", planVersion.id);
  if (entriesError) throw entriesError;

  const { data: limits, error: limitsError } = await supabase.from("workload_limits").select("*");
  if (limitsError) throw limitsError;
  const limitByDesignation = new Map(limits.map((l) => [l.designation, l.weekly_hours]));

  const faculty: FacultyWorkload[] = (facultyProfiles ?? []).map((p) => {
    const own = (allEntries ?? []).filter((e) => e.faculty_id === p.id);
    const breakdown = Object.entries(
      own.reduce<Record<string, number>>((acc, e) => {
        acc[e.responsibility_type] = (acc[e.responsibility_type] ?? 0) + Number(e.weekly_hours);
        return acc;
      }, {})
    ).map(([responsibilityType, hours]) => ({ responsibilityType, hours }));
    const weeklyHours = breakdown.reduce((sum, b) => sum + b.hours, 0);
    const limitHours = p.designation ? limitByDesignation.get(p.designation) ?? null : null;

    return {
      facultyId: p.id,
      fullName: p.full_name,
      designation: p.designation,
      weeklyHours,
      limitHours,
      status: classifyWorkload(weeklyHours, limitHours),
      breakdown,
    };
  });

  const counts = faculty.reduce(
    (acc, f) => {
      if (f.status === "over") acc.over++;
      else if (f.status === "at_limit") acc.atLimit++;
      else acc.within++;
      return acc;
    },
    { within: 0, atLimit: 0, over: 0 }
  );

  return { planVersionNumber: planVersion.version_number, faculty, counts };
}
