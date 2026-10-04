import { chatCompletion, GroqUnavailableError } from "@/lib/ai/groq";
import { generateFormalRequestText, type RequestContext } from "@/lib/requests/templates";

/**
 * Spec's Communication Generator. Tries Groq for more natural wording;
 * falls back to the deterministic template (lib/requests/templates.ts) on
 * any failure — a faculty member submitting a leave request should never
 * be blocked by an AI outage. Either path returns the exact same shape,
 * so callers don't need to know which one fired.
 */
export async function generateFormalRequestTextAI(
  ctx: RequestContext
): Promise<{ subject: string; body: string; source: "ai" | "fallback" }> {
  try {
    const prompt = buildPrompt(ctx);
    const raw = await chatCompletion(
      [
        {
          role: "system",
          content:
            "You draft short, formal institutional request letters for a faculty member to send to their Head of Department. " +
            "Return ONLY the letter body text — no subject line, no preamble, no markdown formatting, no quotation marks around it.",
        },
        { role: "user", content: prompt },
      ],
      { temperature: 0.5, maxTokens: 400 }
    );

    const body = raw.trim();
    if (!body) throw new GroqUnavailableError("Empty response");

    const fallback = generateFormalRequestText(ctx);
    return { subject: fallback.subject, body, source: "ai" };
  } catch {
    // Deliberately swallow the specific error here — the fallback template
    // is a complete, correct substitute, not a degraded experience, so
    // there's nothing the caller needs to know except which path was taken.
    const fallback = generateFormalRequestText(ctx);
    return { ...fallback, source: "fallback" };
  }
}

function buildPrompt(ctx: RequestContext): string {
  switch (ctx.type) {
    case "leave":
      return (
        `Write a formal ${ctx.mandatory ? "mandatory leave" : "leave"} request letter.\n` +
        `From: ${ctx.requesterName}\nTo: ${ctx.hodName}, Head of Department, ${ctx.departmentName}\n` +
        `Dates: ${ctx.startDate} to ${ctx.endDate}\n` +
        `${ctx.reason ? `Reason: ${ctx.reason}\n` : ""}`
      );
    case "workload_review":
      return (
        `Write a formal workload review request letter.\n` +
        `From: ${ctx.requesterName}\nTo: ${ctx.hodName}, Head of Department, ${ctx.departmentName}\n` +
        `${ctx.details ? `Details: ${ctx.details}\n` : ""}`
      );
    case "duty_swap":
      return (
        `Write a formal duty swap request letter.\n` +
        `From: ${ctx.requesterName}\nTo: ${ctx.hodName}, Head of Department, ${ctx.departmentName}\n` +
        `${ctx.details ? `Details: ${ctx.details}\n` : ""}`
      );
    case "schedule_conflict":
      return (
        `Write a formal schedule conflict report letter.\n` +
        `From: ${ctx.requesterName}\nTo: ${ctx.hodName}, Head of Department, ${ctx.departmentName}\n` +
        `${ctx.details ? `Details: ${ctx.details}\n` : ""}`
      );
  }
}
