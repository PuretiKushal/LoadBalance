"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { exportLessonPlanPdf, exportQuizPdf, exportAssignmentPdf, exportPptx } from "@/lib/exports/client";
import type { LessonPlan, Quiz, Assignment, PptOutline } from "@/lib/ai/schemas";
import type { ExportType } from "@/lib/types/database";

type ExportableKind = "lesson_plan" | "quiz" | "assignment" | "ppt_outline";

const EXPORT_TYPE_BY_KIND: Record<ExportableKind, ExportType> = {
  lesson_plan: "pdf_lesson_plan",
  quiz: "pdf_quiz",
  assignment: "pdf_assignment",
  ppt_outline: "pptx_slides",
};

const EXTENSION_BY_KIND: Record<ExportableKind, string> = {
  lesson_plan: "pdf",
  quiz: "pdf",
  assignment: "pdf",
  ppt_outline: "pptx",
};

export async function exportAndUpload(
  kind: ExportableKind,
  data: LessonPlan | Quiz | Assignment | PptOutline
): Promise<{ error: string } | { success: true; downloadUrl: string; fileName: string }> {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };

  let generated: { bytes: Buffer; contentType: string };
  try {
    switch (kind) {
      case "lesson_plan":
        generated = await exportLessonPlanPdf(data as LessonPlan);
        break;
      case "quiz":
        generated = await exportQuizPdf(data as Quiz);
        break;
      case "assignment":
        generated = await exportAssignmentPdf(data as Assignment);
        break;
      case "ppt_outline":
        generated = await exportPptx(data as PptOutline);
        break;
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Export generation failed" };
  }

  const supabase = await createClient();
  const fileName = `${data.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${Date.now()}.${EXTENSION_BY_KIND[kind]}`;
  const storagePath = `${profile.id}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from("exports")
    .upload(storagePath, generated.bytes, { contentType: generated.contentType, upsert: false });
  if (uploadError) return { error: `Upload failed: ${uploadError.message}` };

  const { error: recordError } = await supabase.from("exports").insert({
    user_id: profile.id,
    export_type: EXPORT_TYPE_BY_KIND[kind],
    storage_path: storagePath,
    request_context: { kind, title: data.title },
  });
  if (recordError) return { error: `Could not record export: ${recordError.message}` };

  const { data: signedUrlData, error: signError } = await supabase.storage
    .from("exports")
    .createSignedUrl(storagePath, 60 * 10); // 10 minutes — plenty for an immediate download click
  if (signError || !signedUrlData) return { error: "File was saved but the download link could not be created" };

  return { success: true, downloadUrl: signedUrlData.signedUrl, fileName };
}
