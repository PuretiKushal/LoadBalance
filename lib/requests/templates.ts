import type { RequestType } from "@/lib/types/database";

export interface RequestContext {
  requesterName: string;
  hodName: string;
  departmentName: string;
  type: RequestType;
  // leave-specific
  startDate?: string;
  endDate?: string;
  mandatory?: boolean;
  reason?: string;
  // generic
  details?: string;
}

/**
 * Deterministic today; the spec's "Communication Generator" (Groq) is
 * meant to eventually replace the body of this function with an LLM call
 * that produces more natural wording — but the call site, the "regenerate
 * only changes text" contract, and the return shape all stay identical, so
 * swapping it in later doesn't touch anything else.
 */
export function generateFormalRequestText(ctx: RequestContext): { subject: string; body: string } {
  const today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

  switch (ctx.type) {
    case "leave": {
      const kind = ctx.mandatory ? "mandatory leave" : "leave";
      const subject = `${kind === "mandatory leave" ? "Mandatory leave" : "Leave"} request — ${ctx.requesterName} (${ctx.startDate} to ${ctx.endDate})`;
      const body =
        `Dear ${ctx.hodName},\n\n` +
        `I am writing to request ${kind} from ${ctx.startDate} to ${ctx.endDate}. ` +
        `${ctx.reason ? `Reason: ${ctx.reason}. ` : ""}` +
        `I understand this may affect scheduled classes in the ${ctx.departmentName} department and request that ` +
        `the necessary rescheduling or substitution be arranged.\n\n` +
        `Submitted on ${today}.\n\n` +
        `Regards,\n${ctx.requesterName}`;
      return { subject, body };
    }
    case "workload_review": {
      const subject = `Workload review request — ${ctx.requesterName}`;
      const body =
        `Dear ${ctx.hodName},\n\n` +
        `I would like to request a review of my current weekly workload allocation in the ${ctx.departmentName} department. ` +
        `${ctx.details ? `${ctx.details} ` : ""}` +
        `I would appreciate it if this could be assessed against departmental workload norms.\n\n` +
        `Submitted on ${today}.\n\n` +
        `Regards,\n${ctx.requesterName}`;
      return { subject, body };
    }
    case "duty_swap": {
      const subject = `Duty swap request — ${ctx.requesterName}`;
      const body =
        `Dear ${ctx.hodName},\n\n` +
        `I am requesting a swap of an assigned duty. ${ctx.details ? `${ctx.details} ` : ""}` +
        `Please let me know if further information is needed to process this request.\n\n` +
        `Submitted on ${today}.\n\n` +
        `Regards,\n${ctx.requesterName}`;
      return { subject, body };
    }
    case "schedule_conflict": {
      const subject = `Schedule conflict report — ${ctx.requesterName}`;
      const body =
        `Dear ${ctx.hodName},\n\n` +
        `I am reporting a scheduling conflict in my current timetable. ${ctx.details ? `${ctx.details} ` : ""}` +
        `I would appreciate a review and correction of the affected slot(s).\n\n` +
        `Submitted on ${today}.\n\n` +
        `Regards,\n${ctx.requesterName}`;
      return { subject, body };
    }
  }
}
