import { requireRole } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { getDepartmentWorkloadSummary } from "@/lib/workload/calculate";
import { getDepartmentSetupSummary } from "@/lib/scheduling/setup";
import { listDepartmentRequests } from "@/lib/requests/actions";
import { AppShell } from "@/components/AppShell";

export default async function DashboardPage() {
  const profile = await requireRole(["hod", "admin"]);
  const supabase = await createClient();

  const [summary, setup, requests] = await Promise.all([
    profile.department_id
      ? getDepartmentWorkloadSummary(supabase, profile.department_id)
      : Promise.resolve({ planVersionNumber: null, faculty: [], counts: { within: 0, atLimit: 0, over: 0 } }),
    profile.department_id
      ? getDepartmentSetupSummary(profile.department_id)
      : Promise.resolve({ sections: [], courses: [], timeSlotCount: 0, qualifications: [], facultyList: [], coordinators: [] }),
    profile.department_id ? listDepartmentRequests(profile.department_id) : Promise.resolve([]),
  ]);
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

      {!summary.planVersionNumber && (
        <div className="card panel" style={{ marginBottom: "1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "flex-start", flexWrap: "wrap" }}>
            <div>
              <h3>Get your department ready</h3>
              <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginTop: "6px" }}>
                Complete these steps once. You can invite faculty with your department access code in Settings.
              </p>
            </div>
            <span className="pill" style={{ background: "var(--teal-dim)", color: "var(--teal)" }}>
              {[
                setup.sections.length > 0,
                setup.courses.length > 0,
                setup.timeSlotCount > 0,
                setup.facultyList.length > 0,
                setup.qualifications.length > 0,
              ].filter(Boolean).length}/5 complete
            </span>
          </div>
          <div style={{ display: "grid", gap: ".65rem", marginTop: "1rem" }}>
            {[
              { label: "Add sections", done: setup.sections.length > 0, href: "/schedule#sections", detail: "Create the classes you need to schedule." },
              { label: "Add courses", done: setup.courses.length > 0, href: "/schedule#courses", detail: "Enter course hours and sessions per week." },
              { label: "Generate weekly time slots", done: setup.timeSlotCount > 0, href: "/schedule#time-slots", detail: "Set the days and periods available." },
              { label: "Register faculty", done: setup.facultyList.length > 0, href: "/settings", detail: "Share your department access code with faculty." },
              { label: "Set faculty qualifications", done: setup.qualifications.length > 0, href: "/schedule#qualifications", detail: "Match faculty members to the courses and sections they can teach." },
            ].map((step) => (
              <a key={step.label} href={step.href} style={{ display: "flex", alignItems: "center", gap: "10px", padding: ".65rem .75rem", border: "1px solid var(--line)", borderRadius: "6px", textDecoration: "none" }}>
                <span aria-hidden="true" style={{ color: step.done ? "var(--teal)" : "var(--paper-dim)", fontSize: "1rem" }}>
                  {step.done ? "✓" : "○"}
                </span>
                <span style={{ flex: 1 }}>
                  <b style={{ display: "block", fontSize: ".85rem", color: "var(--paper)" }}>{step.label}</b>
                  <span style={{ display: "block", fontSize: ".75rem", color: "var(--paper-dim)" }}>{step.detail}</span>
                </span>
                <span style={{ color: "var(--teal)", fontSize: ".8rem" }}>Open →</span>
              </a>
            ))}
          </div>
          {setup.sections.length > 0 && setup.courses.length > 0 && setup.timeSlotCount > 0 && setup.facultyList.length > 0 && setup.qualifications.length > 0 && (
            <a href="/schedule#simulation" className="btn-primary" style={{ display: "inline-block", marginTop: "1rem" }}>
              Run your first simulation →
            </a>
          )}
        </div>
      )}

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
