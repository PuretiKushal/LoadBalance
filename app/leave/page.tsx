import { requireRole } from "@/lib/auth/rbac";
import { listDepartmentRequests } from "@/lib/requests/actions";
import { AppShell } from "@/components/AppShell";
import ReviewCard from "./ReviewCard";

export default async function LeaveReviewPage() {
  const profile = await requireRole(["hod", "admin"]);
  const requests = profile.department_id ? await listDepartmentRequests(profile.department_id) : [];

  const pending = requests.filter((r) => r.status === "pending");
  const reviewed = requests.filter((r) => r.status !== "pending");

  return (
    <AppShell role={profile.role} fullName={profile.full_name} badges={{ "/leave": pending.length || undefined }}>
      <div className="topbar">
        <div>
          <h1>Requests</h1>
          <p>Review and act on faculty leave requests</p>
        </div>
      </div>

      <p style={{ fontFamily: "var(--font-mono)", fontSize: ".68rem", textTransform: "uppercase", letterSpacing: ".05em", color: "var(--paper-dim)", marginBottom: "12px" }}>
        Pending ({pending.length})
      </p>
      <div style={{ maxWidth: "640px", display: "flex", flexDirection: "column", gap: "1rem", marginBottom: "2rem" }}>
        {pending.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>Nothing pending review.</p>
        ) : (
          pending.map((r) => <ReviewCard key={r.id} request={r} />)
        )}
      </div>

      {reviewed.length > 0 && (
        <>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: ".68rem", textTransform: "uppercase", letterSpacing: ".05em", color: "var(--paper-dim)", marginBottom: "12px" }}>
            Reviewed
          </p>
          <div style={{ maxWidth: "640px", display: "flex", flexDirection: "column", gap: "1rem" }}>
            {reviewed.map((r) => (
              <ReviewCard key={r.id} request={r} />
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}
