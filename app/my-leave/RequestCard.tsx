"use client";

import { useState, useTransition } from "react";
import { regenerateRequestText, updateRequestBody, type RequestWithLeave } from "@/lib/requests/actions";

const statusPill: Record<string, { bg: string; color: string }> = {
  pending: { bg: "var(--hold-dim)", color: "var(--hold)" },
  analyzed: { bg: "var(--hold-dim)", color: "var(--hold)" },
  simulated: { bg: "var(--hold-dim)", color: "var(--hold)" },
  approved: { bg: "var(--teal-dim)", color: "var(--teal)" },
  rejected: { bg: "var(--flag-dim)", color: "var(--flag)" },
};

export default function RequestCard({ request }: { request: RequestWithLeave }) {
  const [body, setBody] = useState(request.body);
  const [subject, setSubject] = useState(request.subject);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(body);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const canEdit = request.status === "pending";
  const pill = statusPill[request.status];

  function handleRegenerate() {
    setError(null);
    startTransition(async () => {
      const result = await regenerateRequestText(request.id);
      if (result.error) setError(result.error);
      else if (result.subject && result.body) {
        setSubject(result.subject);
        setBody(result.body);
        setDraft(result.body);
      }
    });
  }

  function handleSaveEdit() {
    setError(null);
    const formData = new FormData();
    formData.set("body", draft);
    startTransition(async () => {
      const result = await updateRequestBody(request.id, formData);
      if (result.error) setError(result.error);
      else {
        setBody(draft);
        setIsEditing(false);
      }
    });
  }

  return (
    <div className="card panel">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", marginBottom: "8px" }}>
        <p style={{ fontWeight: 500 }}>{subject}</p>
        <span className="pill" style={{ background: pill.bg, color: pill.color }}>
          {request.status}
        </span>
      </div>
      {request.leave && (
        <p style={{ fontSize: ".78rem", color: "var(--paper-dim)", marginBottom: "12px" }}>
          {request.leave.mandatory ? "Mandatory leave" : "Leave"} · {request.leave.start_date} to{" "}
          {request.leave.end_date}
        </p>
      )}

      {isEditing ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={6}
          style={{
            width: "100%",
            marginBottom: "12px",
            background: "var(--ink)",
            border: "1px solid var(--line)",
            borderRadius: "4px",
            padding: ".5rem",
            fontSize: ".85rem",
            color: "var(--paper)",
          }}
        />
      ) : (
        <p style={{ whiteSpace: "pre-line", fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "12px" }}>
          {body}
        </p>
      )}

      {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "8px" }}>{error}</p>}

      {canEdit && (
        <div style={{ display: "flex", gap: "8px" }}>
          {isEditing ? (
            <>
              <button onClick={handleSaveEdit} disabled={isPending} className="btn-ghost btn-sm">
                Save
              </button>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setDraft(body);
                }}
                className="btn-ghost btn-sm"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button onClick={handleRegenerate} disabled={isPending} className="btn-ghost btn-sm">
                {isPending ? "Regenerating…" : "Regenerate wording"}
              </button>
              <button onClick={() => setIsEditing(true)} className="btn-ghost btn-sm">
                Edit
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
