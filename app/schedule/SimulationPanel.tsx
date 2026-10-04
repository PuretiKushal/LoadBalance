"use client";

import { useState, useTransition } from "react";
import { runSimulation, approveSimulation, rejectSimulation, type SimulationSummary } from "@/lib/scheduling/actions";

export function SimulationPanel({ initial }: { initial: SimulationSummary | null }) {
  const [simulation, setSimulation] = useState(initial);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [lastRunSummary, setLastRunSummary] = useState<{ changes: number; exceptions: Record<string, number> } | null>(null);

  function handleRun() {
    setError(null);
    setLastRunSummary(null);
    startTransition(async () => {
      const result = await runSimulation();
      if (result.error) {
        setError(result.error);
        return;
      }
      setLastRunSummary({ changes: result.changesCount ?? 0, exceptions: result.exceptions ?? {} });
      // Re-fetch isn't wired here to keep this a plain client update — a full
      // page revalidation (revalidatePath server-side) already happened, so
      // navigating away and back shows the persisted state either way.
      setSimulation({
        id: result.simulationId!,
        status: Object.keys(result.exceptions ?? {}).length > 0 ? "exception_required" : "valid",
        proposedVersionNumber: null,
        proposedVersionStatus: "proposed",
        extraHoursSummary: result.exceptions ?? null,
        createdAt: new Date().toISOString(),
      });
    });
  }

  function handleDecision(decision: "approved" | "rejected") {
    if (!simulation) return;
    setError(null);
    startTransition(async () => {
      const result = decision === "approved" ? await approveSimulation(simulation.id) : await rejectSimulation(simulation.id);
      if (result.error) setError(result.error);
      else setSimulation({ ...simulation, proposedVersionStatus: decision === "approved" ? "published" : "rejected" });
    });
  }

  const isReviewable = simulation && simulation.proposedVersionStatus === "proposed";

  return (
    <div className="card panel">
      <h3>Run Simulation</h3>
      <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
        Uses the real OR-Tools optimizer against your current setup. Nothing becomes official until you approve it —
        the published timetable is untouched until then.
      </p>
      <button onClick={handleRun} disabled={isPending} className="btn-primary" style={{ marginBottom: "1rem" }}>
        {isPending ? "Solving…" : "Run Simulation"}
      </button>

      {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{error}</p>}

      {lastRunSummary && (
        <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
          Proposed plan differs from the current one in {lastRunSummary.changes} assignment(s).
        </p>
      )}

      {simulation && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: "1rem" }}>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
            <span
              className="pill"
              style={{
                background: simulation.status === "exception_required" ? "var(--flag-dim)" : "var(--teal-dim)",
                color: simulation.status === "exception_required" ? "var(--flag)" : "var(--teal)",
              }}
            >
              {simulation.status === "exception_required" ? "Exception Required" : "Valid"}
            </span>
            <span style={{ fontSize: ".8rem", color: "var(--paper-dim)" }}>
              Status: {simulation.proposedVersionStatus ?? "—"}
            </span>
          </div>

          {simulation.status === "exception_required" && simulation.extraHoursSummary && (
            <div style={{ marginBottom: "1rem" }}>
              <p style={{ fontSize: ".8rem", color: "var(--flag)", marginBottom: "6px" }}>
                No fully compliant plan exists — the following faculty would need temporary extra hours:
              </p>
              <ul style={{ fontSize: ".82rem", color: "var(--paper-dim)", paddingLeft: "1.2rem" }}>
                {Object.entries(simulation.extraHoursSummary).map(([facultyId, extra]) => (
                  <li key={facultyId}>
                    {facultyId}: +{extra}h over their weekly cap
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isReviewable && (
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => handleDecision("approved")} disabled={isPending} className="btn-primary btn-sm">
                {simulation.status === "exception_required" ? "Approve with Exception" : "Approve & Publish"}
              </button>
              <button onClick={() => handleDecision("rejected")} disabled={isPending} className="btn-ghost btn-sm">
                Reject
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
