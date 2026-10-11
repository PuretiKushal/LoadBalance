import { chatCompletion, GroqUnavailableError } from "@/lib/ai/groq";
import { bulkCourseListSchema, parseAiJson, type BulkCourseList } from "@/lib/ai/schemas";

type ParseResult = { ok: true; data: BulkCourseList } | { ok: false; error: string };

/**
 * Turns messy, free-form pasted text (copied from an email, an old
 * timetable, a spreadsheet dump — anything) into a structured course list.
 * Same validated-AI-output pattern as the rest of lib/ai: never trust the
 * response until it passes bulkCourseListSchema, and the caller always gets
 * a chance to review/edit every row before anything is actually inserted.
 */
export async function parseCoursesWithAI(rawText: string): Promise<ParseResult> {
  try {
    const raw = await chatCompletion(
      [
        {
          role: "system",
          content:
            'Extract a list of courses from whatever text the user pastes — it may be messy, ' +
            "inconsistently formatted, or copied from a spreadsheet or email. Respond with ONLY valid JSON: " +
            '{"courses": [{"code": string, "name": string, "type": "theory"|"lab", "requiredHours": number, "sessionsPerWeek": number}]}. ' +
            "requiredHours is hours PER SESSION (not weekly total). If sessions/week or hours aren't stated, " +
            "make a reasonable default (theory: 1 hour/session, 3 sessions/week; lab: 2 hours/session, 1 session/week). " +
            "If a course's type isn't stated, infer from its name (e.g. containing 'Lab' means type lab).",
        },
        { role: "user", content: rawText },
      ],
      { temperature: 0.2, jsonMode: true, maxTokens: 2000 }
    );
    const validated = parseAiJson(bulkCourseListSchema, raw);
    if (!validated.ok) return { ok: false, error: `AI response failed validation: ${validated.error}` };
    return { ok: true, data: validated.data };
  } catch (err) {
    const message = err instanceof GroqUnavailableError ? err.message : "AI parsing is unavailable right now";
    return { ok: false, error: message };
  }
}
