"use server";

import { getCurrentProfile } from "@/lib/auth/rbac";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { generateLessonPlan, generateQuiz, generateAssignment, generatePptOutline } from "@/lib/ai/facultyCopilot";

export type CopilotKind = "lesson_plan" | "quiz" | "assignment" | "ppt_outline";

export async function runFacultyCopilot(kind: CopilotKind, formData: FormData) {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };

  const topic = String(formData.get("topic") ?? "").trim();
  if (!topic) return { error: "Enter a topic" };

  let result;
  switch (kind) {
    case "lesson_plan":
      result = await generateLessonPlan(topic, Number(formData.get("duration") ?? 50));
      break;
    case "quiz":
      result = await generateQuiz(topic, Number(formData.get("count") ?? 10), ["easy", "medium", "hard"]);
      break;
    case "assignment":
      result = await generateAssignment(topic, formData.get("withRubric") === "on");
      break;
    case "ppt_outline":
      result = await generatePptOutline(topic, Number(formData.get("slideCount") ?? 10));
      break;
  }

  const admin = createServiceRoleClient();
  await admin.from("ai_conversations").insert({
    user_id: profile.id,
    role_context: "faculty_copilot",
    messages: [{ kind, topic, result }],
  });

  return result;
}
