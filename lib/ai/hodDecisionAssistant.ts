import { chatCompletion, GroqUnavailableError } from "@/lib/ai/groq";
import { hodAnalysisSchema, parseAiJson, type HodAnalysis } from "@/lib/ai/schemas";

export interface LeaveAnalysisContext {
  facultyName: string;
  startDate: string;
  endDate: string;
  mandatory: boolean;
  reason: string;
  affectedSessions: { courseName: string; sectionName: string; dayOfWeek: number; time: string }[];
  possibleSubstitutes: { name: string; currentWeeklyHours: number; weeklyCap: number | null }[];
}

/**
 * Advisory only — spec section 23: "The AI layer must never be the final
 * source of truth... Groq is used for generation, explanation, and
 * structured assistance, not direct official mutation." This function
 * returns an opinion for the HOD to read; nothing it returns is ever
 * written to plan_versions/timetable_entries. The actual feasibility
 * determination for publishing still runs through the OR-Tools optimizer,
 * not this.
 */
export async function analyzeLeaveRequest(
  ctx: LeaveAnalysisContext
): Promise<{ ok: true; analysis: HodAnalysis } | { ok: false; error: string }> {
  try {
    const raw = await chatCompletion(
      [
        {
          role: "system",
          content:
            "You are an assistant helping a Head of Department evaluate a faculty leave request. " +
            "You explain impact and feasibility — you never decide policy and never claim a plan is officially approved. " +
            'Respond with ONLY valid JSON matching this shape: {"summary": string, "affectedSessions": ' +
            '[{"description": string, "suggestedCoverage": string}], ' +
            '"feasibility": "feasible" | "feasible_with_exception" | "needs_manual_review", "reasoning": string}',
        },
        { role: "user", content: buildAnalysisPrompt(ctx) },
      ],
      { temperature: 0.3, jsonMode: true, maxTokens: 800 }
    );

    const validated = parseAiJson(hodAnalysisSchema, raw);
    if (!validated.ok) return { ok: false, error: `AI response failed validation: ${validated.error}` };
    return { ok: true, analysis: validated.data };
  } catch (err) {
    const message = err instanceof GroqUnavailableError ? err.message : "AI analysis is unavailable right now";
    return { ok: false, error: message };
  }
}

function buildAnalysisPrompt(ctx: LeaveAnalysisContext): string {
  const sessionsList = ctx.affectedSessions
    .map((s) => `- ${s.courseName} for section ${s.sectionName}, day ${s.dayOfWeek} at ${s.time}`)
    .join("\n");
  const substitutesList = ctx.possibleSubstitutes
    .map((s) => `- ${s.name}: currently ${s.currentWeeklyHours}h/week (cap: ${s.weeklyCap ?? "unknown"}h)`)
    .join("\n");

  return (
    `Faculty member: ${ctx.facultyName}\n` +
    `Leave type: ${ctx.mandatory ? "Mandatory" : "Voluntary"}\n` +
    `Dates: ${ctx.startDate} to ${ctx.endDate}\n` +
    `Reason: ${ctx.reason}\n\n` +
    `Sessions this faculty member is currently assigned to during this period:\n${sessionsList || "(none found)"}\n\n` +
    `Other faculty who could potentially cover, with their current load:\n${substitutesList || "(none identified)"}\n\n` +
    `Assess whether this leave can be accommodated, note any workload concerns for potential substitutes, ` +
    `and state your feasibility judgment.`
  );
}
