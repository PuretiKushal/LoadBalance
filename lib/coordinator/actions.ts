"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { getSectionTimetable } from "@/lib/timetable/queries";
import { getPublishedPlanVersion } from "@/lib/workload/calculate";
import { exportCirculationTimetablePdf } from "@/lib/exports/client";

async function requireCoordinator() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "faculty" || !profile.is_coordinator || !profile.coordinator_section_id) {
    return { ok: false as const, error: "You aren't set up as a section coordinator" };
  }
  if (!profile.department_id) return { ok: false as const, error: "Your account isn't linked to a department yet" };
  return { ok: true as const, profile, sectionId: profile.coordinator_section_id, departmentId: profile.department_id };
}

export async function getCoordinatorSectionView(): Promise<
  | { ok: true; sectionName: string; planVersionNumber: number | null; cells: Awaited<ReturnType<typeof getSectionTimetable>>["cells"] }
  | { ok: false; error: string }
> {
  const auth = await requireCoordinator();
  if (!auth.ok) return { ok: false, error: auth.error };

  const supabase = await createClient();
  const [{ data: section }, timetable] = await Promise.all([
    supabase.from("sections").select("name").eq("id", auth.sectionId).single(),
    getSectionTimetable(supabase, auth.sectionId, auth.departmentId),
  ]);

  return {
    ok: true,
    sectionName: section?.name ?? "Unknown section",
    planVersionNumber: timetable.planVersionNumber,
    cells: timetable.cells,
  };
}

export async function generateCirculationPdf(): Promise<
  { ok: true; downloadUrl: string; fileName: string } | { ok: false; error: string }
> {
  const auth = await requireCoordinator();
  if (!auth.ok) return { ok: false, error: auth.error };

  const supabase = await createClient();
  const [{ data: section }, timetable, planVersion] = await Promise.all([
    supabase.from("sections").select("name").eq("id", auth.sectionId).single(),
    getSectionTimetable(supabase, auth.sectionId, auth.departmentId),
    getPublishedPlanVersion(supabase, auth.departmentId),
  ]);

  if (!timetable.planVersionNumber || timetable.cells.length === 0) {
    return { ok: false, error: "No published timetable exists yet for this section" };
  }

  let generated: { bytes: Buffer; contentType: string };
  try {
    generated = await exportCirculationTimetablePdf({
      sectionName: section?.name ?? "Section",
      versionNumber: timetable.planVersionNumber,
      effectiveDate: planVersion?.effective_from ?? new Date().toISOString().slice(0, 10),
      entries: timetable.cells.map((c) => ({
        dayOfWeek: c.dayOfWeek,
        startTime: c.startTime,
        endTime: c.endTime,
        slotType: c.slotType,
        courseCode: c.courseCode,
        courseName: c.courseName,
        facultyName: c.facultyName,
        roomName: c.roomName,
      })),
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "PDF generation failed" };
  }

  const fileName = `${(section?.name ?? "section").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-v${timetable.planVersionNumber}-${Date.now()}.pdf`;
  const storagePath = `${auth.profile.id}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from("exports")
    .upload(storagePath, generated.bytes, { contentType: generated.contentType, upsert: false });
  if (uploadError) return { ok: false, error: `Upload failed: ${uploadError.message}` };

  await supabase.from("exports").insert({
    user_id: auth.profile.id,
    export_type: "pdf_circulation_timetable",
    storage_path: storagePath,
    request_context: { sectionId: auth.sectionId, versionNumber: timetable.planVersionNumber },
  });

  const { data: signedUrlData, error: signError } = await supabase.storage
    .from("exports")
    .createSignedUrl(storagePath, 60 * 10);
  if (signError || !signedUrlData) return { ok: false, error: "File was saved but the download link could not be created" };

  return { ok: true, downloadUrl: signedUrlData.signedUrl, fileName };
}
