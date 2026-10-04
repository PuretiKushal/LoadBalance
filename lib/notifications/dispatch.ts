import { createServiceRoleClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/notifications/email";
import { sendWhatsApp } from "@/lib/notifications/whatsapp";

export interface NotifyInput {
  userId: string;
  eventType: string; // e.g. 'LEAVE_APPROVED', 'PLAN_APPROVED', 'DUTY_ASSIGNED' — matches spec's event table
  subject: string;
  emailHtml: string;
  whatsappText: string;
  payload?: Record<string, unknown>;
}

export interface NotifyResult {
  inApp: "sent";
  email: "sent" | "failed" | "skipped";
  whatsapp: "sent" | "failed" | "skipped";
}

/**
 * Spec: "In-app remains the source of truth; external delivery failure
 * must not erase the official change." Concretely: the in-app row is
 * always written first and always succeeds from the caller's perspective
 * (if THAT insert fails, something is badly wrong with the DB, not with a
 * flaky external provider) — email/WhatsApp failures are recorded but
 * never thrown, so a broken Resend key can't block an approval flow.
 */
export async function notifyUser(input: NotifyInput): Promise<NotifyResult> {
  const admin = createServiceRoleClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("email, phone")
    .eq("id", input.userId)
    .single();

  await admin.from("notifications").insert({
    user_id: input.userId,
    event_type: input.eventType,
    channel: "in_app",
    status: "sent",
    payload: input.payload ?? {},
  });

  let emailStatus: NotifyResult["email"] = "skipped";
  if (profile?.email) {
    const result = await sendEmail({ to: profile.email, subject: input.subject, html: input.emailHtml });
    emailStatus = result.sent ? "sent" : "failed";
    await admin.from("notifications").insert({
      user_id: input.userId,
      event_type: input.eventType,
      channel: "email",
      status: emailStatus,
      payload: { ...input.payload, ...(result.sent ? {} : { reason: result.reason }) },
    });
  }

  let whatsappStatus: NotifyResult["whatsapp"] = "skipped";
  if (profile?.phone) {
    const result = await sendWhatsApp(profile.phone, input.whatsappText);
    whatsappStatus = result.sent ? "sent" : "failed";
    await admin.from("notifications").insert({
      user_id: input.userId,
      event_type: input.eventType,
      channel: "whatsapp",
      status: whatsappStatus,
      payload: { ...input.payload, ...(result.sent ? {} : { reason: result.reason }) },
    });
  }

  return { inApp: "sent", email: emailStatus, whatsapp: whatsappStatus };
}
