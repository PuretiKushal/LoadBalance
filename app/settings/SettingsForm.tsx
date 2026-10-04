"use client";

import { useFormState, useFormStatus } from "react-dom";
import { updateFullName, updateDesignation } from "@/lib/settings/actions";

type State = { error?: string; success?: boolean };

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn-ghost btn-sm">
      {pending ? "Saving…" : label}
    </button>
  );
}

export function NameForm({ currentName }: { currentName: string }) {
  const [state, action] = useFormState<State, FormData>(async (_prev, fd) => (await updateFullName(fd)) ?? {}, {});
  return (
    <form action={action}>
      <div className="field">
        <label>Full name</label>
        <input name="fullName" defaultValue={currentName} required />
      </div>
      {state.error && <p style={{ color: "var(--flag)", fontSize: ".8rem", marginBottom: "8px" }}>{state.error}</p>}
      {state.success && <p style={{ color: "var(--teal)", fontSize: ".8rem", marginBottom: "8px" }}>Saved.</p>}
      <SubmitButton label="Save name" />
    </form>
  );
}

const DESIGNATION_LABELS: Record<string, string> = {
  professor: "Professor (10h/week cap)",
  associate_professor: "Associate Professor (16h/week cap)",
  assistant_professor: "Assistant Professor (20h/week cap)",
};

export function DesignationForm({ currentDesignation }: { currentDesignation: string | null }) {
  const [state, action] = useFormState<State, FormData>(async (_prev, fd) => (await updateDesignation(fd)) ?? {}, {});
  return (
    <form action={action}>
      <div className="field">
        <label>Designation</label>
        <select name="designation" defaultValue={currentDesignation ?? ""} required>
          <option value="" disabled>
            Choose…
          </option>
          {Object.entries(DESIGNATION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <p style={{ fontSize: ".73rem", color: "var(--paper-dim)", marginTop: "6px" }}>
          Determines your weekly workload cap used by the optimizer and workload dashboard.
        </p>
      </div>
      {state.error && <p style={{ color: "var(--flag)", fontSize: ".8rem", marginBottom: "8px" }}>{state.error}</p>}
      {state.success && <p style={{ color: "var(--teal)", fontSize: ".8rem", marginBottom: "8px" }}>Saved.</p>}
      <SubmitButton label="Save designation" />
    </form>
  );
}
