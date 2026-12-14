import { requireRole } from "@/lib/auth/rbac";
import { AppShell } from "@/components/AppShell";
import { getDepartmentSetupSummary } from "@/lib/scheduling/setup";
import { getLatestSimulation } from "@/lib/scheduling/actions";
import { SectionForm, CourseForm, TimeSlotForm, QualifyForm, CoordinatorForm } from "./SetupForms";
import { SimulationPanel } from "./SimulationPanel";
import { BulkCourseImport } from "./BulkCourseImport";
import { BulkTimetableImport } from "./BulkTimetableImport";
import { BulkQualifyGrid } from "./BulkQualifyGrid";

export default async function SchedulePage() {
  const profile = await requireRole(["hod", "admin"]);

  const summary = profile.department_id
    ? await getDepartmentSetupSummary(profile.department_id)
    : { sections: [], courses: [], timeSlotCount: 0, qualifications: [], facultyList: [], coordinators: [] };
  const latestSimulation = profile.department_id ? await getLatestSimulation(profile.department_id) : null;

  return (
    <AppShell role={profile.role} fullName={profile.full_name}>
      <div className="topbar">
        <div>
          <h1>Schedule</h1>
          <p>Set up your department once, then let the optimizer build and rebalance the timetable.</p>
        </div>
      </div>

      <div id="sections" className="card panel" style={{ marginBottom: "1.5rem" }}>
        <h3>1. Sections ({summary.sections.length})</h3>
        <SectionForm />
        {summary.sections.length > 0 && (
          <table style={{ marginTop: "1rem" }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Branch</th>
                <th className="center">Semester</th>
              </tr>
            </thead>
            <tbody>
              {summary.sections.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.branch}</td>
                  <td className="center">{s.semester}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div id="courses" className="card panel" style={{ marginBottom: "1.5rem" }}>
        <h3>2. Courses ({summary.courses.length})</h3>
        <CourseForm />
        <BulkCourseImport />
        {summary.courses.length > 0 && (
          <table style={{ marginTop: "1rem" }}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Type</th>
                <th className="center">Hrs/session</th>
                <th className="center">Sessions/wk</th>
              </tr>
            </thead>
            <tbody>
              {summary.courses.map((c) => (
                <tr key={c.id}>
                  <td>{c.code}</td>
                  <td>{c.name}</td>
                  <td style={{ color: "var(--paper-dim)" }}>{c.type}</td>
                  <td className="center">{c.requiredHours}</td>
                  <td className="center">{c.sessionsPerWeek}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <BulkTimetableImport />

      <div id="time-slots" className="card panel" style={{ marginBottom: "1.5rem" }}>
        <h3>3. Weekly Time-Slot Grid</h3>
        <TimeSlotForm existingCount={summary.timeSlotCount} />
      </div>

      <div id="qualifications" className="card panel" style={{ marginBottom: "1.5rem" }}>
        <h3>4. Faculty Qualifications ({summary.qualifications.length})</h3>
        {summary.facultyList.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>
            No faculty have registered with your department&apos;s access code yet.
          </p>
        ) : summary.courses.length === 0 || summary.sections.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>Add at least one course and section first.</p>
        ) : (
          <>
            <QualifyForm summary={summary} />
            <BulkQualifyGrid summary={summary} />
          </>
        )}
        {summary.qualifications.length > 0 && (
          <table style={{ marginTop: "1rem" }}>
            <thead>
              <tr>
                <th>Faculty</th>
                <th>Course</th>
                <th>Section</th>
              </tr>
            </thead>
            <tbody>
              {summary.qualifications.map((q) => (
                <tr key={q.id}>
                  <td>{q.facultyName}</td>
                  <td>{q.courseCode}</td>
                  <td>{q.sectionName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div id="coordinators" className="card panel" style={{ marginBottom: "1.5rem" }}>
        <h3>5. Section Coordinators ({summary.coordinators.length})</h3>
        <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
          A coordinator gets a second dashboard showing their section&apos;s full weekly timetable and a
          downloadable circulation copy.
        </p>
        {summary.facultyList.length === 0 || summary.sections.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>Add faculty and at least one section first.</p>
        ) : (
          <CoordinatorForm summary={summary} />
        )}
        {summary.coordinators.length > 0 && (
          <table style={{ marginTop: "1rem" }}>
            <thead>
              <tr>
                <th>Faculty</th>
                <th>Section</th>
              </tr>
            </thead>
            <tbody>
              {summary.coordinators.map((c) => (
                <tr key={c.facultyId}>
                  <td>{c.facultyName}</td>
                  <td>{c.sectionName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div id="simulation"><SimulationPanel initial={latestSimulation} /></div>
    </AppShell>
  );
}
