/**
 * Twilio WhatsApp Sandbox client. Same pattern as email.ts and groq.ts —
 * real code, safe no-op until credentials exist. Per the spec, demo
 * recipient numbers must pre-join the sandbox with the provided "join
 * <code>" message before this will actually deliver to them — that's a
 * one-time manual step on Twilio's side, not something this code can do.
 */

export type SendWhatsAppResult = { sent: true } | { sent: false; reason: string };

export async function sendWhatsApp(toPhoneNumber: string, body: string): Promise<SendWhatsAppResult> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_WHATSAPP_FROM; // e.g. "whatsapp:+14155238886" (the sandbox number)

  if (!accountSid || !authToken || !fromNumber) {
    return { sent: false, reason: "Twilio credentials are not fully configured — WhatsApp notifications are disabled until set up" };
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const params = new URLSearchParams({
    From: fromNumber,
    To: `whatsapp:${toPhoneNumber}`,
    Body: body,
  });

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      cache: "no-store",
    });

    if (!response.ok) {
      return { sent: false, reason: `Twilio returned ${response.status}: ${await response.text()}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: `Could not reach Twilio: ${(err as Error).message}` };
  }
}
