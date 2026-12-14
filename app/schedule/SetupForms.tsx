"use client";

import { useFormState, useFormStatus } from "react-dom";

type ActionState = { error?: string; success?: boolean; count?: number };
import {
  createSection,
  createCourse,
  generateStandardTimeSlots,
  qualifyFacultyForCourse,
  assignCoordinator,
  type DepartmentSetupSummary,
} from "@/lib/scheduling/setup";

function SubmitButton({ label, disabled = false }: { label: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || disabled} className="btn-ghost btn-sm">
      {pending ? "Saving…" : label}
    </button>
  );
}

function ErrorText({ error }: { error?: string }) {
  if (!error) return null;
  return <p style={{ color: "var(--flag)", fontSize: ".8rem", marginTop: "6px" }}>{error}</p>;
}

export function SectionForm() {
  const [state, action] = useFormState<ActionState, FormData>(async (_prev, fd) => (await createSection(fd)) ?? {}, {});
  return (
    <form action={action} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 90px 90px 120px auto", gap: "8px", alignItems: "end" }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Section name</label>
        <input name="name" required placeholder="III AI-A" />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Branch</label>
        <input name="branch" required placeholder="CSE-AI" />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Year</label>
        <select name="year" required defaultValue="1">
          <option value="1">I</option>
          <option value="2">II</option>
          <option value="3">III</option>
          <option value="4">IV</option>
        </select>
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Semester</label>
        <input name="semester" type="number" required min={1} max={8} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Academic year</label>
        <input name="academicYear" required placeholder="2026-27" />
      </div>
      <SubmitButton label="Add section" />
      <div style={{ gridColumn: "1 / -1" }}>
        <ErrorText error={state.error} />
      </div>
    </form>
  );
}

export function CourseForm() {
  const [state, action] = useFormState<ActionState, FormData>(async (_prev, fd) => (await createCourse(fd)) ?? {}, {});
  return (
    <form action={action} style={{ display: "grid", gridTemplateColumns: "80px 1fr 90px 110px 110px auto", gap: "8px", alignItems: "end" }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Code</label>
        <input name="code" required placeholder="DBMS" />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Name</label>
        <input name="name" required placeholder="Database Systems" />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Type</label>
        <select name="type" defaultValue="theory">
          <option value="theory">Theory</option>
          <option value="lab">Lab</option>
        </select>
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Hrs/session</label>
        <input name="requiredHours" type="number" step="0.5" required defaultValue={1} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Sessions/wk</label>
        <input name="sessionsPerWeek" type="number" required defaultValue={3} />
      </div>
      <SubmitButton label="Add course" />
      <div style={{ gridColumn: "1 / -1" }}>
        <ErrorText error={state.error} />
      </div>
    </form>
  );
}

export function TimeSlotForm({ existingCount }: { existingCount: number }) {
  const [state, action] = useFormState<ActionState, FormData>(async (_prev, fd) => (await generateStandardTimeSlots(fd)) ?? {}, {});
  return (
    <form action={action} style={{ display: "grid", gridTemplateColumns: "90px 110px 110px 100px auto", gap: "8px", alignItems: "end" }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Days/week</label>
        <input name="days" type="number" required defaultValue={6} min={1} max={7} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Periods/day</label>
        <input name="periodsPerDay" type="number" required defaultValue={7} min={1} max={12} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Minutes/period</label>
        <input name="periodMinutes" type="number" required defaultValue={50} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Start hour (24h)</label>
        <input name="startHour" type="number" required defaultValue={9} min={0} max={23} />
      </div>
      <SubmitButton label="Generate grid" disabled={existingCount > 0} />
      <div style={{ gridColumn: "1 / -1" }}>
        {existingCount > 0 && (
          <p style={{ fontSize: ".78rem", color: "var(--paper-dim)" }}>
            {existingCount} slots already exist. Grid replacement isn't available yet; generating again could create duplicate periods.
          </p>
        )}
        <ErrorText error={state.error} />
      </div>
    </form>
  );
}

export function QualifyForm({ summary }: { summary: DepartmentSetupSummary }) {
  const [state, action] = useFormState<ActionState, FormData>(async (_prev, fd) => (await qualifyFacultyForCourse(fd)) ?? {}, {});
  return (
    <form action={action} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "8px", alignItems: "end" }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Faculty</label>
        <select name="facultyId" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {summary.facultyList.map((f) => (
            <option key={f.id} value={f.id}>
              {f.fullName}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Course</label>
        <select name="courseId" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {summary.courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Section</label>
        <select name="sectionId" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {summary.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <SubmitButton label="Assign" />
      <div style={{ gridColumn: "1 / -1" }}>
        <ErrorText error={state.error} />
      </div>
    </form>
  );
}

export function CoordinatorForm({ summary }: { summary: DepartmentSetupSummary }) {
  const [state, action] = useFormState<ActionState, FormData>(async (_prev, fd) => (await assignCoordinator(fd)) ?? {}, {});
  return (
    <form action={action} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: "8px", alignItems: "end" }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Faculty</label>
        <select name="facultyId" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {summary.facultyList.map((f) => (
            <option key={f.id} value={f.id}>
              {f.fullName}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Coordinates section</label>
        <select name="sectionId" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {summary.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <SubmitButton label="Assign coordinator" />
      <div style={{ gridColumn: "1 / -1" }}>
        <ErrorText error={state.error} />
      </div>
    </form>
  );
}
