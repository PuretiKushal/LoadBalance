"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { generateFormalRequestText } from "@/lib/requests/templates";
import { generateFormalRequestTextAI } from "@/lib/ai/communicationGenerator";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { notifyUser } from "@/lib/notifications/dispatch";

async function writeAuditLog(params: {
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}) {
  // Service-role client on purpose — see 0002_rls.sql: audit_logs has no
  // insert policy for regular users at all, by design.
  const admin = createServiceRoleClient();
  await admin.from("audit_logs").insert({
    actor_id: params.actorId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    before: params.before ?? null,
    after: params.after ?? null,
  });
}

const leaveRequestSchema = z.object({
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  mandatory: z.coerce.boolean(),
  reason: z.string().min(1, "Reason is required"),
});

export async function createLeaveRequest(formData: FormData) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "faculty") return { error: "Only faculty can submit leave requests" };

  const parsed = leaveRequestSchema.safeParse({
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    mandatory: formData.get("mandatory") === "on",
    reason: formData.get("reason"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { startDate, endDate, mandatory, reason } = parsed.data;
  if (!profile.department_id) return { error: "Your account isn't linked to a department yet" };

  const supabase = await createClient();
  const { data: hod } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("department_id", profile.department_id)
    .eq("role", "hod")
    .maybeSingle();
  const { data: department } = await supabase
    .from("departments")
    .select("name")
    .eq("id", profile.department_id)
    .single();

  const { subject, body } = generateFormalRequestText({
    requesterName: profile.full_name,
    hodName: hod?.full_name ?? "HOD",
    departmentName: department?.name ?? "the department",
    type: "leave",
    startDate,
    endDate,
    mandatory,
    reason,
  });

  const { data: request, error: requestError } = await supabase
    .from("requests")
    .insert({ requester_id: profile.id, type: "leave", subject, body })
    .select()
    .single();
  if (requestError || !request) return { error: requestError?.message ?? "Could not create request" };

  const { error: leaveError } = await supabase.from("leave_requests").insert({
    request_id: request.id,
    start_date: startDate,
    end_date: endDate,
    mandatory,
    reason,
  });
  if (leaveError) return { error: leaveError.message };

  await writeAuditLog({
    actorId: profile.id,
    action: "request.created",
    entityType: "requests",
    entityId: request.id,
    after: { type: "leave", startDate, endDate, mandatory },
  });

  if (hod?.id) {
    await notifyUser({
      userId: hod.id,
      eventType: "REQUEST_SUBMITTED",
      subject: "A new faculty request needs review",
      emailHtml: "<p>A faculty member submitted a new leave request. Open LoadBalance to review it.</p>",
      whatsappText: "A new faculty leave request is waiting for your review in LoadBalance.",
      payload: { requestId: request.id, requestType: "leave" },
    });
  }

  if (hod?.id) {
    await notifyUser({
      userId: hod.id,
      eventType: "REQUEST_SUBMITTED",
      subject: "A new faculty request needs review",
      emailHtml: "<p>A faculty member submitted a new request. Open LoadBalance to review it.</p>",
      whatsappText: "A new faculty request is waiting for your review in LoadBalance.",
      payload: { requestId: request.id, requestType: parsed.data.type },
    });
  }

  revalidatePath("/my-leave");
  return { success: true, requestId: request.id };
}

const genericRequestSchema = z.object({
  type: z.enum(["workload_review", "duty_swap", "schedule_conflict"]),
  details: z.string().min(1, "Please describe your request"),
});

/**
 * Covers the 3 request types that don't need a dedicated child table the
 * way leave does (no structured dates/mandatory flag to store) — just a
 * free-text description folded into the same autofilled-formal-wording
 * pattern as createLeaveRequest.
 */
export async function createGenericRequest(formData: FormData) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "faculty") return { error: "Only faculty can submit requests" };

  const parsed = genericRequestSchema.safeParse({
    type: formData.get("type"),
    details: formData.get("details"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!profile.department_id) return { error: "Your account isn't linked to a department yet" };

  const supabase = await createClient();
  const { data: hod } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("department_id", profile.department_id)
    .eq("role", "hod")
    .maybeSingle();
  const { data: department } = await supabase
    .from("departments")
    .select("name")
    .eq("id", profile.department_id)
    .single();

  const { subject, body } = generateFormalRequestText({
    requesterName: profile.full_name,
    hodName: hod?.full_name ?? "HOD",
    departmentName: department?.name ?? "the department",
    type: parsed.data.type,
    details: parsed.data.details,
  });

  const { data: request, error: requestError } = await supabase
    .from("requests")
    .insert({ requester_id: profile.id, type: parsed.data.type, subject, body })
    .select()
    .single();
  if (requestError || !request) return { error: requestError?.message ?? "Could not create request" };

  await writeAuditLog({
    actorId: profile.id,
    action: "request.created",
    entityType: "requests",
    entityId: request.id,
    after: { type: parsed.data.type },
  });

  revalidatePath("/my-leave");
  return { success: true, requestId: request.id };
}

/**
 * Spec's "Permission rule": regenerating a request changes only
 * communication text; it never changes an official allocation. This
 * function only ever touches requests.subject/body — nothing else.
 */
export async function regenerateRequestText(requestId: string) {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };

  const supabase = await createClient();
  const { data: request, error: fetchError } = await supabase
    .from("requests")
    .select("id, type, status, requester_id")
    .eq("id", requestId)
    .single();
  if (fetchError || !request) return { error: "Request not found" };
  if (request.requester_id !== profile.id) return { error: "Not your request" };
  if (request.status !== "pending") return { error: "Can't regenerate a request that's already been reviewed" };

  const { data: leave } = await supabase
    .from("leave_requests")
    .select("*")
    .eq("request_id", requestId)
    .maybeSingle();

  // Generic request types (workload_review/duty_swap/schedule_conflict) have
  // no dedicated child table for their original raw details — rephrasing
  // works from the current formal body instead, so regeneration still has
  // real content to work with rather than nothing.
  const { data: currentRequest } = await supabase.from("requests").select("body").eq("id", requestId).single();

  if (!profile.department_id) return { error: "Your account isn't linked to a department yet" };

  const { data: hod } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("department_id", profile.department_id)
    .eq("role", "hod")
    .maybeSingle();
  const { data: department } = await supabase
    .from("departments")
    .select("name")
    .eq("id", profile.department_id)
    .single();

  const { subject, body } = await generateFormalRequestTextAI({
    requesterName: profile.full_name,
    hodName: hod?.full_name ?? "HOD",
    departmentName: department?.name ?? "the department",
    type: request.type,
    startDate: leave?.start_date,
    endDate: leave?.end_date,
    mandatory: leave?.mandatory,
    reason: leave?.reason,
    details: leave ? undefined : currentRequest?.body,
  });
  const { error: updateError } = await supabase
    .from("requests")
    .update({ subject, body, updated_at: new Date().toISOString() })
    .eq("id", requestId);
  if (updateError) return { error: updateError.message };

  revalidatePath("/my-leave");
  return { success: true, subject, body };
}

const editBodySchema = z.object({ body: z.string().min(1, "Message can't be empty") });

export async function updateRequestBody(requestId: string, formData: FormData) {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };

  const parsed = editBodySchema.safeParse({ body: formData.get("body") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: request, error: fetchError } = await supabase
    .from("requests")
    .select("requester_id, status")
    .eq("id", requestId)
    .single();
  if (fetchError || !request) return { error: "Request not found" };
  if (request.requester_id !== profile.id) return { error: "Not your request" };
  if (request.status !== "pending") return { error: "Can't edit a request that's already been reviewed" };

  const { error: updateError } = await supabase
    .from("requests")
    .update({ body: parsed.data.body, updated_at: new Date().toISOString() })
    .eq("id", requestId);
  if (updateError) return { error: updateError.message };

  revalidatePath("/my-leave");
  return { success: true };
}

/**
 * HOD status transition. Deliberately simple (approve/reject only) at this
 * stage — the spec's fuller flow (AI analysis → Simulate → approve) needs
 * the OR-Tools optimizer service and Groq HOD Decision Assistant, which
 * come later; this covers the plain CRUD status change so the request
 * workflow is genuinely usable end-to-end before those exist.
 */
export async function reviewRequest(requestId: string, decision: "approved" | "rejected") {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "hod" && profile.role !== "admin")) {
    return { error: "Only an HOD can review requests" };
  }

  const supabase = await createClient();
  const { data: request, error: fetchError } = await supabase
    .from("requests")
    .select("id, status, requester_id")
    .eq("id", requestId)
    .single();
  if (fetchError || !request) return { error: "Request not found" };

  const { error: updateError } = await supabase
    .from("requests")
    .update({ status: decision, updated_at: new Date().toISOString() })
    .eq("id", requestId);
  if (updateError) return { error: updateError.message };

  await writeAuditLog({
    actorId: profile.id,
    action: `request.${decision}`,
    entityType: "requests",
    entityId: requestId,
    before: { status: request.status },
    after: { status: decision },
  });

  // In-app is always recorded; email/WhatsApp are attempted on top and
  // never block or reverse the decision above if they fail (spec: "external
  // delivery failure must not erase the official change").
  await notifyUser({
    userId: request.requester_id,
    eventType: decision === "approved" ? "REQUEST_APPROVED" : "REQUEST_REJECTED",
    subject: decision === "approved" ? "Your request has been approved" : "Your request has been reviewed",
    emailHtml: `<p>Your request has been <b>${decision}</b> by your HOD.</p>`,
    whatsappText: `Your LoadBalance request has been ${decision}.`,
    payload: { requestId },
  });

  revalidatePath("/leave");
  return { success: true };
}

export interface RequestWithLeave {
  id: string;
  requester_id: string;
  type: "leave" | "workload_review" | "duty_swap" | "schedule_conflict";
  subject: string;
  body: string;
  status: "pending" | "analyzed" | "simulated" | "approved" | "rejected";
  created_at: string;
  updated_at: string;
  leave?: { start_date: string; end_date: string; mandatory: boolean; reason: string } | null;
  requesterName?: string;
}

export async function listMyRequests(facultyId: string): Promise<RequestWithLeave[]> {
  const supabase = await createClient();
  const { data: requests, error } = await supabase
    .from("requests")
    .select("*")
    .eq("requester_id", facultyId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const leaveIds = (requests ?? []).filter((r) => r.type === "leave").map((r) => r.id);
  const { data: leaves } = leaveIds.length
    ? await supabase.from("leave_requests").select("*").in("request_id", leaveIds)
    : { data: [] };
  const leaveByRequestId = new Map((leaves ?? []).map((l) => [l.request_id, l]));

  return (requests ?? []).map((r) => ({ ...r, leave: leaveByRequestId.get(r.id) ?? null }));
}

export async function listDepartmentRequests(departmentId: string): Promise<RequestWithLeave[]> {
  const supabase = await createClient();
  // RLS already restricts requests to the caller's own department for
  // non-HOD roles and to the HOD's department for HOD — this department_id
  // filter is applied via a subquery on profiles rather than an unsafe
  // embedded join, so it stays fully typed.
  const { data: departmentFacultyIds } = await supabase
    .from("profiles")
    .select("id")
    .eq("department_id", departmentId);
  const requesterIds = (departmentFacultyIds ?? []).map((p) => p.id);
  if (requesterIds.length === 0) return [];

  const { data: requests, error } = await supabase
    .from("requests")
    .select("*")
    .in("requester_id", requesterIds)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const { data: facultyProfiles } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", requesterIds);
  const nameById = new Map((facultyProfiles ?? []).map((p) => [p.id, p.full_name]));

  const leaveIds = (requests ?? []).filter((r) => r.type === "leave").map((r) => r.id);
  const { data: leaves } = leaveIds.length
    ? await supabase.from("leave_requests").select("*").in("request_id", leaveIds)
    : { data: [] };
  const leaveByRequestId = new Map((leaves ?? []).map((l) => [l.request_id, l]));

  return (requests ?? []).map((r) => ({
    ...r,
    leave: leaveByRequestId.get(r.id) ?? null,
    requesterName: nameById.get(r.requester_id) ?? "Unknown",
  }));
}
