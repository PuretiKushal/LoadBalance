import { chatCompletion, GroqUnavailableError } from "@/lib/ai/groq";
import type { z } from "zod";
import {
  lessonPlanSchema,
  quizSchema,
  assignmentSchema,
  pptOutlineSchema,
  parseAiJson,
  type LessonPlan,
  type Quiz,
  type Assignment,
  type PptOutline,
} from "@/lib/ai/schemas";

type CopilotResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function generateStructured<T>(
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodType<T, z.ZodTypeDef, any>
): Promise<CopilotResult<T>> {
  try {
    const raw = await chatCompletion(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      { temperature: 0.5, jsonMode: true, maxTokens: 1500 }
    );
    const validated = parseAiJson(schema, raw);
    if (!validated.ok) return { ok: false, error: `AI response failed validation: ${validated.error}` };
    return { ok: true, data: validated.data };
  } catch (err) {
    const message = err instanceof GroqUnavailableError ? err.message : "AI generation is unavailable right now";
    return { ok: false, error: message };
  }
}

export async function generateLessonPlan(topic: string, durationMinutes: number): Promise<CopilotResult<LessonPlan>> {
  return generateStructured<LessonPlan>(
    'Generate a structured lesson plan. Respond with ONLY valid JSON: {"title": string, "durationMinutes": number, ' +
      '"objectives": string[], "sections": [{"heading": string, "minutes": number, "content": string}], "materialsNeeded": string[]}. ' +
      "The sections' minutes must sum to approximately durationMinutes.",
    `Topic: ${topic}\nDuration: ${durationMinutes} minutes`,
    lessonPlanSchema
  );
}

export async function generateQuiz(
  topic: string,
  count: number,
  difficulties: ("easy" | "medium" | "hard")[]
): Promise<CopilotResult<Quiz>> {
  return generateStructured<Quiz>(
    'Generate quiz questions. Respond with ONLY valid JSON: {"title": string, "questions": [{"question": string, ' +
      '"difficulty": "easy"|"medium"|"hard", "options": string[], "correctAnswerIndex": number, "explanation": string}]}. ' +
      "correctAnswerIndex must be a valid index into that question's own options array.",
    `Topic: ${topic}\nNumber of questions: ${count}\nDifficulty levels to include: ${difficulties.join(", ")}`,
    quizSchema
  );
}

export async function generateAssignment(topic: string, withRubric: boolean): Promise<CopilotResult<Assignment>> {
  return generateStructured<Assignment>(
    'Generate an assignment brief. Respond with ONLY valid JSON: {"title": string, "instructions": string, ' +
      '"rubric": [{"criterion": string, "maxPoints": number}]}.',
    `Topic: ${topic}\n${withRubric ? "Include a detailed grading rubric." : "Include a simple rubric."}`,
    assignmentSchema
  );
}

export async function generatePptOutline(topic: string, slideCount: number): Promise<CopilotResult<PptOutline>> {
  return generateStructured<PptOutline>(
    'Generate a slide-by-slide presentation outline. Respond with ONLY valid JSON: {"title": string, ' +
      '"slides": [{"title": string, "bullets": string[]}]}. Each slide should have 2-5 concise bullets.',
    `Topic: ${topic}\nNumber of slides: ${slideCount}`,
    pptOutlineSchema
  );
}
