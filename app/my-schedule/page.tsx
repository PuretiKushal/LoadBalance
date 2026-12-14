import { requireRole } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { getFacultyTimetable } from "@/lib/timetable/queries";
import { getFacultyWorkload } from "@/lib/workload/calculate";
import { AppShell } from "@/components/AppShell";

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function MySchedulePage() {
  const profile = await requireRole(["faculty"]);
  const supabase = await createClient();

  const [timetable, workload] = profile.department_id
    ? await Promise.all([
        getFacultyTimetable(supabase, profile.id, profile.department_id),
        getFacultyWorkload(supabase, profile.id, profile.department_id),
      ])
    : [{ planVersionNumber: null, cells: [] }, null];

  const sortedCells = [...timetable.cells].sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
  );

  return (
    <AppShell role="faculty" fullName={profile.full_name} isCoordinator={profile.is_coordinator}>
      <div className="topbar">
        <div>
          <h1>My Schedule</h1>
          <p>{timetable.planVersionNumber ? `Published plan v${timetable.planVersionNumber}` : "No published plan yet"}</p>
        </div>
      </div>

      {workload && (
        <div className="stat-grid" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
          <div className="stat-card">
            <span className="lbl">Weekly Hours</span>
            <span className="val">{workload.weeklyHours}h</span>
          </div>
          <div className="stat-card">
            <span className="lbl">Limit</span>
            <span className="val">{workload.limitHours ?? "—"}h</span>
          </div>
          <div className="stat-card">
            <span className="lbl">Status</span>
            <span
              className="val"
              style={{
                color:
                  workload.status === "over" ? "var(--flag)" : workload.status === "at_limit" ? "var(--hold)" : "var(--teal)",
              }}
            >
              {workload.status === "over" ? "Over" : workload.status === "at_limit" ? "At limit" : "Within"}
            </span>
          </div>
        </div>
      )}

      <div className="card panel">
        <h3>Weekly Timetable</h3>
        {sortedCells.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>
            No published timetable yet — periods will appear here once the department's schedule is approved.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th>Time</th>
                <th>Course</th>
                <th>Room</th>
              </tr>
            </thead>
            <tbody>
              {sortedCells.map((c) => (
                <tr key={c.timeSlotId}>
                  <td>{DAY_NAMES[c.dayOfWeek]}</td>
                  <td style={{ fontFamily: "var(--font-mono)", fontSize: ".72rem", color: "var(--paper-dim)" }}>
                    {c.startTime}–{c.endTime}
                  </td>
                  <td>
                    {c.slotType === "break" ? (
                      <span style={{ color: "var(--paper-dim)" }}>Break</span>
                    ) : (
                      `${c.courseCode ?? ""} ${c.courseName ?? ""}`.trim()
                    )}
                  </td>
                  <td style={{ color: "var(--paper-dim)" }}>{c.roomName ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}
