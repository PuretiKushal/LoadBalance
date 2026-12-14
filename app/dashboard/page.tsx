import { requireRole } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { getDepartmentWorkloadSummary } from "@/lib/workload/calculate";
import { listDepartmentRequests } from "@/lib/requests/actions";
import { AppShell } from "@/components/AppShell";

export default async function DashboardPage() {
  const profile = await requireRole(["hod", "admin"]);
  const supabase = await createClient();

  const summary = profile.department_id
    ? await getDepartmentWorkloadSummary(supabase, profile.department_id)
    : { planVersionNumber: null, faculty: [], counts: { within: 0, atLimit: 0, over: 0 } };

  const requests = profile.department_id ? await listDepartmentRequests(profile.department_id) : [];
  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <AppShell role={profile.role} fullName={profile.full_name} badges={{ "/leave": pendingCount || undefined }}>
      <div className="topbar">
        <div>
          <h1>Good morning, {profile.full_name.split(" ").pop()} 👋</h1>
          <p>
            {summary.planVersionNumber
              ? `Published plan v${summary.planVersionNumber}`
              : "No published plan yet — nothing to show until a timetable is generated and approved."}
          </p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="lbl">Faculty Over Limit</span>
          <span className="val flag">{summary.counts.over}</span>
          <span className="sub">out of {summary.faculty.length}</span>
        </div>
        <div className="stat-card">
          <span className="lbl">At Limit</span>
          <span className="val" style={{ color: "var(--hold)" }}>
            {summary.counts.atLimit}
          </span>
        </div>
        <div className="stat-card">
          <span className="lbl">Within Limit</span>
          <span className="val" style={{ color: "var(--teal)" }}>
            {summary.counts.within}
          </span>
        </div>
        <div className="stat-card">
          <span className="lbl">Pending Requests</span>
          <span className="val">{pendingCount}</span>
          <a href="/leave" style={{ fontFamily: "var(--font-mono)", fontSize: ".68rem", color: "var(--teal)" }}>
            Review →
          </a>
        </div>
      </div>

      <div className="card panel">
        <h3>Faculty Workload</h3>
        {summary.faculty.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>
            No faculty have a published plan to report against yet. Once a schedule is generated and approved,
            weekly hours will show here.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Faculty</th>
                <th>Designation</th>
                <th className="center">Hours</th>
                <th className="center">Limit</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {summary.faculty.map((f) => (
                <tr key={f.facultyId}>
                  <td>{f.fullName}</td>
                  <td style={{ color: "var(--paper-dim)" }}>{f.designation ?? "—"}</td>
                  <td className="center">{f.weeklyHours}h</td>
                  <td className="center">{f.limitHours ?? "—"}h</td>
                  <td>
                    <span
                      className="pill"
                      style={{
                        background:
                          f.status === "over" ? "var(--flag-dim)" : f.status === "at_limit" ? "var(--hold-dim)" : "var(--teal-dim)",
                        color: f.status === "over" ? "var(--flag)" : f.status === "at_limit" ? "var(--hold)" : "var(--teal)",
                      }}
                    >
                      {f.status === "over" ? "Over" : f.status === "at_limit" ? "At limit" : "Within"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}
