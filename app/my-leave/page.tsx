import { requireRole } from "@/lib/auth/rbac";
import { listMyRequests } from "@/lib/requests/actions";
import { AppShell } from "@/components/AppShell";
import NewRequestForm from "./NewRequestForm";
import RequestCard from "./RequestCard";

export default async function MyRequestsPage() {
  const profile = await requireRole(["faculty"]);
  const requests = await listMyRequests(profile.id);

  return (
    <AppShell role="faculty" fullName={profile.full_name} isCoordinator={profile.is_coordinator}>
      <div className="topbar">
        <div>
          <h1>My Requests</h1>
          <p>Leave, workload review, duty swap, or schedule conflict — submitted requests and their status</p>
        </div>
      </div>
      <div style={{ maxWidth: "640px", marginBottom: "2rem" }}>
        <NewRequestForm />
      </div>
      <div style={{ maxWidth: "640px", display: "flex", flexDirection: "column", gap: "1rem" }}>
        {requests.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>No requests submitted yet.</p>
        ) : (
          requests.map((r) => <RequestCard key={r.id} request={r} />)
        )}
      </div>
    </AppShell>
  );
}
