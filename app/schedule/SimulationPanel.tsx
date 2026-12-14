"use client";

import { useEffect, useState, useTransition } from "react";
import { runSimulation, approveSimulation, rejectSimulation, type SimulationSummary } from "@/lib/scheduling/actions";
import { getSimulationReview, type SimulationReview } from "@/lib/scheduling/review";

export function SimulationPanel({ initial }: { initial: SimulationSummary | null }) {
  const [simulation, setSimulation] = useState(initial);
  const [review, setReview] = useState<SimulationReview | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [lastRunSummary, setLastRunSummary] = useState<{ changes: number } | null>(null);

  useEffect(() => {
    if (!initial) return;
    getSimulationReview(initial.id).then(setReview).catch(() => setReview(null));
  }, [initial?.id]);

  function loadReview(id: string) {
    getSimulationReview(id).then(setReview).catch(() => setReview(null));
  }

  function handleRun() {
    setError(null);
    setLastRunSummary(null);
    setReview(null);
    startTransition(async () => {
      const result = await runSimulation();
      if (result.error) { setError(result.error); return; }
      setLastRunSummary({ changes: result.changesCount ?? 0 });
      const next = {
        id: result.simulationId!,
        status: Object.keys(result.exceptions ?? {}).length > 0 ? "exception_required" as const : "valid" as const,
        proposedVersionNumber: null,
        proposedVersionStatus: "proposed",
        extraHoursSummary: result.exceptions ?? null,
        createdAt: new Date().toISOString(),
      };
      setSimulation(next);
      loadReview(next.id);
    });
  }

  function handleDecision(decision: "approved" | "rejected") {
    if (!simulation) return;
    const confirmed = window.confirm(decision === "approved"
      ? "Publish this proposed timetable? It will become the department's official plan."
      : "Reject this proposal? The currently published timetable will remain unchanged.");
    if (!confirmed) return;
    setError(null);
    startTransition(async () => {
      const result = decision === "approved" ? await approveSimulation(simulation.id) : await rejectSimulation(simulation.id);
      if (result.error) setError(result.error);
      else setSimulation({ ...simulation, proposedVersionStatus: decision === "approved" ? "published" : "rejected" });
    });
  }

  const isReviewable = simulation && simulation.proposedVersionStatus === "proposed";
  const changedCount = review?.changes.filter((x) => x.changed).length ?? 0;

  return (
    <div className="card panel">
      <h3>Run Simulation</h3>
      <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
        The optimizer creates a proposal without changing the official timetable. Review the assignments and workload below before publishing.
      </p>
      <button onClick={handleRun} disabled={isPending} className="btn-primary" style={{ marginBottom: "1rem" }}>
        {isPending ? "Solving…" : "Run Simulation"}
      </button>
      {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{error}</p>}
      {lastRunSummary && <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>Optimizer reported {lastRunSummary.changes} changed assignment(s).</p>}

      {simulation && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: "1rem" }}>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginBottom: "12px" }}>
            <span className="pill" style={{ background: simulation.status === "exception_required" ? "var(--flag-dim)" : "var(--teal-dim)", color: simulation.status === "exception_required" ? "var(--flag)" : "var(--teal)" }}>
              {simulation.status === "exception_required" ? "Exception Required" : "Valid"}
            </span>
            <span style={{ fontSize: ".8rem", color: "var(--paper-dim)" }}>Proposal status: {simulation.proposedVersionStatus ?? "—"}</span>
            {review && <span style={{ fontSize: ".8rem", color: "var(--paper-dim)" }}>Version {review.baseVersion} → {review.proposedVersion}</span>}
          </div>

          {simulation.status === "exception_required" && review?.exceptions.length ? (
            <div style={{ marginBottom: "1rem", padding: "12px", borderRadius: "8px", background: "var(--flag-dim)" }}>
              <strong style={{ color: "var(--flag)", fontSize: ".85rem" }}>Workload exceptions need attention</strong>
              <ul style={{ fontSize: ".82rem", color: "var(--paper-dim)", paddingLeft: "1.2rem", marginTop: "6px" }}>
                {review.exceptions.map((item) => <li key={item.faculty}>{item.faculty}: +{item.extraHours}h over the weekly cap</li>)}
              </ul>
            </div>
          ) : null}

          {!review && simulation.proposedVersionStatus === "proposed" && <p style={{ color: "var(--paper-dim)", fontSize: ".85rem" }}>Loading the timetable comparison…</p>}

          {review && (
            <>
              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", margin: "12px 0 16px" }}>
                <div><strong>{review.changes.length}</strong><div style={{ color: "var(--paper-dim)", fontSize: ".75rem" }}>Proposed sessions</div></div>
                <div><strong>{changedCount}</strong><div style={{ color: "var(--paper-dim)", fontSize: ".75rem" }}>New or changed slots</div></div>
                <div><strong>{review.workload.length}</strong><div style={{ color: "var(--paper-dim)", fontSize: ".75rem" }}>Faculty with workload</div></div>
              </div>

              <h4 style={{ marginBottom: "8px" }}>Proposed timetable</h4>
              {review.changes.length === 0 ? <p style={{ color: "var(--paper-dim)", fontSize: ".85rem" }}>No timetable assignments were returned.</p> : (
                <div style={{ overflowX: "auto" }}>
                  <table><thead><tr><th>Section</th><th>Course</th><th>Faculty</th><th>Day</th><th>Time</th><th>Status</th></tr></thead>
                    <tbody>{review.changes.map((item) => <tr key={item.key}><td>{item.section}</td><td>{item.course}</td><td>{item.faculty}</td><td>{item.day}</td><td>{item.time}</td><td>{item.changed ? "Changed / new" : "Unchanged"}</td></tr>)}</tbody>
                  </table>
                </div>
              )}

              <h4 style={{ margin: "18px 0 8px" }}>Faculty workload comparison</h4>
              {review.workload.length === 0 ? <p style={{ color: "var(--paper-dim)", fontSize: ".85rem" }}>No workload totals are available for this proposal.</p> : (
                <div style={{ overflowX: "auto" }}>
                  <table><thead><tr><th>Faculty</th><th className="center">Before (hrs/wk)</th><th className="center">Proposed (hrs/wk)</th><th className="center">Weekly cap</th><th className="center">Difference</th></tr></thead>
                    <tbody>{review.workload.map((item) => <tr key={item.faculty}><td>{item.faculty}</td><td className="center">{item.before.toFixed(1)}</td><td className="center">{item.after.toFixed(1)}</td><td className="center">{item.cap == null ? "—" : item.cap.toFixed(1)}</td><td className="center">{item.after - item.before > 0 ? "+" : ""}{(item.after - item.before).toFixed(1)}{item.cap != null && item.after > item.cap ? " · Over cap" : ""}</td></tr>)}</tbody>
                  </table>
                </div>
              )}

              {review.previous.length > 0 && <details style={{ marginTop: "14px" }}>
                <summary style={{ cursor: "pointer", fontSize: ".85rem" }}>View previous timetable ({review.previous.length} sessions)</summary>
                <div style={{ overflowX: "auto", marginTop: "8px" }}>
                  <table><thead><tr><th>Section</th><th>Course</th><th>Faculty</th><th>Day</th><th>Time</th></tr></thead>
                    <tbody>{review.previous.map((item) => <tr key={item.key}><td>{item.section}</td><td>{item.course}</td><td>{item.faculty}</td><td>{item.day}</td><td>{item.time}</td></tr>)}</tbody>
                  </table>
                </div>
              </details>}
            </>
          )}

          {isReviewable && <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "16px" }}>
            <button onClick={() => handleDecision("approved")} disabled={isPending || !review} className="btn-primary btn-sm">{simulation.status === "exception_required" ? "Approve with Exception" : "Approve & Publish"}</button>
            <button onClick={() => handleDecision("rejected")} disabled={isPending} className="btn-ghost btn-sm">Reject</button>
          </div>}
        </div>
      )}
    </div>
  );
}
