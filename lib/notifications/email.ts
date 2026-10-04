/**
 * Resend email client. Same philosophy as lib/ai/groq.ts: fully real code
 * that works the moment RESEND_API_KEY is set, and fails safely (logged,
 * not thrown) when it isn't — a missing email provider should never break
 * the actual in-app action that triggered it (e.g. approving a request).
 */

const RESEND_API_URL = "https://api.resend.com/emails";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
}

export type SendEmailResult = { sent: true } | { sent: false; reason: string };

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.RESEND_FROM_ADDRESS ?? "LoadBalance <notifications@loadbalance.app>";

  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY is not set — email notifications are disabled until configured" };
  }

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ from: fromAddress, to: [input.to], subject: input.subject, html: input.html }),
      cache: "no-store",
    });

    if (!response.ok) {
      return { sent: false, reason: `Resend returned ${response.status}: ${await response.text()}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: `Could not reach Resend: ${(err as Error).message}` };
  }
}
