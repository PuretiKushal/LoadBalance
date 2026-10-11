import { z } from "zod";

/**
 * Every one of these matches spec section 22: "Validate AI outputs against
 * schemas before using them." Groq is asked to return JSON matching one of
 * these shapes; if it doesn't parse, the caller treats that as a failure
 * and falls back — never passes through unvalidated AI output.
 */

export const bulkCourseListSchema = z.object({
  courses: z
    .array(
      z.object({
        code: z.string().min(1),
        name: z.string().min(1),
        type: z.enum(["theory", "lab"]).default("theory"),
        requiredHours: z.number().positive(),
        sessionsPerWeek: z.number().int().positive(),
      })
    )
    .min(1),
});
export type BulkCourseList = z.infer<typeof bulkCourseListSchema>;

export const lessonPlanSchema = z.object({
  title: z.string(),
  durationMinutes: z.number().positive(),
  objectives: z.array(z.string()).min(1),
  sections: z.array(
    z.object({
      heading: z.string(),
      minutes: z.number().positive(),
      content: z.string(),
    })
  ).min(1),
  materialsNeeded: z.array(z.string()).default([]),
});
export type LessonPlan = z.infer<typeof lessonPlanSchema>;

export const quizSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      question: z.string(),
      difficulty: z.enum(["easy", "medium", "hard"]),
      options: z.array(z.string()).min(2).max(6),
      correctAnswerIndex: z.number().int().min(0),
      explanation: z.string().optional(),
    }).refine((q) => q.correctAnswerIndex < q.options.length, {
      message: "correctAnswerIndex must point at an actual option",
      path: ["correctAnswerIndex"],
    })
  ).min(1),
});
export type Quiz = z.infer<typeof quizSchema>;

export const assignmentSchema = z.object({
  title: z.string(),
  instructions: z.string(),
  rubric: z.array(
    z.object({
      criterion: z.string(),
      maxPoints: z.number().positive(),
    })
  ).min(1),
});
export type Assignment = z.infer<typeof assignmentSchema>;

/**
 * Structured slide JSON — spec section 12: "Groq returns structured JSON
 * for PPT requests, including slide title and bullet content. FastAPI
 * validates the JSON and uses python-pptx to build a real downloadable
 * .pptx file." This schema is exactly that validation gate; the actual
 * .pptx building happens in the optimizer-service (the one Python
 * component) once this schema confirms the shape is safe to hand over.
 */
export const pptOutlineSchema = z.object({
  title: z.string(),
  slides: z.array(
    z.object({
      title: z.string(),
      bullets: z.array(z.string()).min(1).max(8),
    })
  ).min(1).max(30),
});
export type PptOutline = z.infer<typeof pptOutlineSchema>;

export const hodAnalysisSchema = z.object({
  summary: z.string(),
  affectedSessions: z.array(
    z.object({
      description: z.string(),
      suggestedCoverage: z.string(),
    })
  ),
  feasibility: z.enum(["feasible", "feasible_with_exception", "needs_manual_review"]),
  reasoning: z.string(),
});
export type HodAnalysis = z.infer<typeof hodAnalysisSchema>;

/**
 * Parses and validates a JSON string against a schema, returning a
 * discriminated result instead of throwing — callers decide what "AI
 * output was garbage" means for their feature (usually: fall back).
 */
export function parseAiJson<T>(schema: z.ZodType<T, z.ZodTypeDef, any>, raw: string): { ok: true; data: T } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "AI response was not valid JSON" };
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    return { ok: false, error: result.error.errors.map((e) => e.message).join("; ") };
  }
  return { ok: true, data: result.data };
}
