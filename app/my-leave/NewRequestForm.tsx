"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { createLeaveRequest, createGenericRequest } from "@/lib/requests/actions";

type State = { error?: string; success?: boolean; requestId?: string };
type RequestKind = "leave" | "workload_review" | "duty_swap" | "schedule_conflict";

const KIND_LABELS: Record<RequestKind, string> = {
  leave: "Leave",
  workload_review: "Workload Review",
  duty_swap: "Duty Swap",
  schedule_conflict: "Schedule Conflict",
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn-primary">
      {pending ? "Submitting…" : "Submit request"}
    </button>
  );
}

export default function NewRequestForm() {
  const [kind, setKind] = useState<RequestKind>("leave");
  const action = kind === "leave" ? createLeaveRequest : createGenericRequest;
  const [state, formAction] = useFormState<State, FormData>(async (_prev, formData) => (await action(formData)) ?? {}, {});

  return (
    <form action={formAction} className="card panel">
      <h3>New Request</h3>
      <div className="field">
        <label>Request type</label>
        <select value={kind} onChange={(e) => setKind(e.target.value as RequestKind)}>
          {Object.entries(KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {kind !== "leave" && <input type="hidden" name="type" value={kind} />}

      {kind === "leave" ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <div className="field">
              <label>Start date</label>
              <input name="startDate" type="date" required />
            </div>
            <div className="field">
              <label>End date</label>
              <input name="endDate" type="date" required />
            </div>
          </div>
          <div className="field">
            <label>Reason</label>
            <textarea name="reason" required rows={3} />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
            <input name="mandatory" type="checkbox" style={{ accentColor: "var(--teal)" }} />
            This is mandatory leave (can&apos;t be voluntarily rescheduled)
          </label>
        </>
      ) : (
        <div className="field">
          <label>{kind === "duty_swap" ? "Which duty, and what you'd like instead" : "Details"}</label>
          <textarea
            name="details"
            required
            rows={4}
            placeholder={
              kind === "workload_review"
                ? "e.g. I'm currently teaching 3 sections while colleagues at my designation teach 2..."
                : kind === "duty_swap"
                ? "e.g. I'd like to swap my Friday lab session with Dr. X's Monday slot..."
                : "e.g. My Tuesday 11am slot overlaps with a mentoring commitment..."
            }
          />
        </div>
      )}

      {state.error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{state.error}</p>}
      {state.success && <p style={{ color: "var(--teal)", fontSize: ".85rem", marginBottom: "1rem" }}>Request submitted.</p>}
      <SubmitButton />
    </form>
  );
}
