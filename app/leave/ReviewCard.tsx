"use client";

import { useState, useTransition } from "react";
import { reviewRequest, type RequestWithLeave } from "@/lib/requests/actions";
import { runHodAnalysisForLeaveRequest } from "@/lib/ai/actions";
import { runLeaveOptimization, approveSimulation, rejectSimulation } from "@/lib/scheduling/actions";
import type { HodAnalysis } from "@/lib/ai/schemas";

const statusPill: Record<string, { bg: string; color: string }> = {
  pending: { bg: "var(--hold-dim)", color: "var(--hold)" },
  analyzed: { bg: "var(--hold-dim)", color: "var(--hold)" },
  simulated: { bg: "var(--hold-dim)", color: "var(--hold)" },
  approved: { bg: "var(--teal-dim)", color: "var(--teal)" },
  rejected: { bg: "var(--flag-dim)", color: "var(--flag)" },
};

const feasibilityPill: Record<HodAnalysis["feasibility"], { bg: string; color: string; label: string }> = {
  feasible: { bg: "var(--teal-dim)", color: "var(--teal)", label: "Feasible" },
  feasible_with_exception: { bg: "var(--hold-dim)", color: "var(--hold)", label: "Feasible with exception" },
  needs_manual_review: { bg: "var(--flag-dim)", color: "var(--flag)", label: "Needs manual review" },
};

export default function ReviewCard({ request }: { request: RequestWithLeave & { requesterName?: string } }) {
  const [status, setStatus] = useState(request.status);
  const [isPending, startTransition] = useTransition();
  const [isAnalyzing, startAnalysis] = useTransition();
  const [isOptimizing, startOptimization] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<HodAnalysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<{
    id: string;
    status: "valid" | "exception_required";
    exceptions: Record<string, number>;
  } | null>(null);
  const pill = statusPill[status];
  const isMandatoryLeave = request.leave?.mandatory === true;

  function decide(decision: "approved" | "rejected") {
    setError(null);
    startTransition(async () => {
      const result = await reviewRequest(request.id, decision);
      if (result.error) setError(result.error);
      else setStatus(decision);
    });
  }

  function askAi() {
    setAnalysisError(null);
    startAnalysis(async () => {
      const result = await runHodAnalysisForLeaveRequest(request.id);
      if ("error" in result) setAnalysisError(result.error);
      else setAnalysis(result.analysis);
    });
  }

  function optimize() {
    setError(null);
    startOptimization(async () => {
      const result = await runLeaveOptimization(request.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setSimulation({
        id: result.simulationId!,
        status: result.status as "valid" | "exception_required",
        exceptions: result.exceptions ?? {},
      });
      setStatus("simulated");
    });
  }

  function decidePlan(decision: "approved" | "rejected") {
    if (!simulation) return;
    setError(null);
    startTransition(async () => {
      const result = decision === "approved" ? await approveSimulation(simulation.id) : await rejectSimulation(simulation.id);
      if (result.error) setError(result.error);
      else setStatus(decision);
    });
  }

  return (
    <div className="card panel">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", marginBottom: "8px" }}>
        <div>
          <p style={{ fontWeight: 500 }}>{request.subject}</p>
          <p style={{ fontSize: ".78rem", color: "var(--paper-dim)" }}>{request.requesterName}</p>
        </div>
        <span className="pill" style={{ background: pill.bg, color: pill.color }}>
          {status}
        </span>
      </div>
      {request.leave && (
        <p style={{ fontSize: ".78rem", color: "var(--paper-dim)", marginBottom: "12px" }}>
          {request.leave.mandatory ? "Mandatory leave" : "Leave"} · {request.leave.start_date} to{" "}
          {request.leave.end_date}
        </p>
      )}
      <p style={{ whiteSpace: "pre-line", fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "12px" }}>
        {request.body}
      </p>

      {request.leave && !analysis && (
        <button onClick={askAi} disabled={isAnalyzing} className="btn-ghost btn-sm" style={{ marginBottom: "12px", marginRight: "8px" }}>
          {isAnalyzing ? "Analyzing…" : "Ask AI to analyze impact"}
        </button>
      )}
      {analysisError && (
        <p style={{ fontSize: ".8rem", color: "var(--paper-dim)", marginBottom: "12px" }}>
          AI analysis unavailable: {analysisError}. You can still review and decide manually.
        </p>
      )}
      {analysis && (
        <div style={{ border: "1px solid var(--line)", borderRadius: "6px", padding: "12px", marginBottom: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span
              className="pill"
              style={{ background: feasibilityPill[analysis.feasibility].bg, color: feasibilityPill[analysis.feasibility].color }}
            >
              {feasibilityPill[analysis.feasibility].label}
            </span>
          </div>
          <p style={{ fontSize: ".84rem", marginBottom: "8px" }}>{analysis.summary}</p>
          {analysis.affectedSessions.length > 0 && (
            <ul style={{ fontSize: ".8rem", color: "var(--paper-dim)", paddingLeft: "1.1rem", marginBottom: "8px" }}>
              {analysis.affectedSessions.map((s, i) => (
                <li key={i}>
                  {s.description} — {s.suggestedCoverage}
                </li>
              ))}
            </ul>
          )}
          <p style={{ fontSize: ".78rem", color: "var(--paper-dim)", fontStyle: "italic" }}>{analysis.reasoning}</p>
        </div>
      )}

      {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "8px" }}>{error}</p>}

      {status === "pending" && isMandatoryLeave && !simulation && (
        <div>
          <p style={{ fontSize: ".8rem", color: "var(--paper-dim)", marginBottom: "8px" }}>
            Mandatory leave — this needs an actual rescheduling attempt, not just a status change.
          </p>
          <button onClick={optimize} disabled={isOptimizing} className="btn-primary btn-sm">
            {isOptimizing ? "Solving…" : "Run Leave Optimization"}
          </button>
        </div>
      )}

      {simulation && status === "simulated" && (
        <div style={{ border: "1px solid var(--line)", borderRadius: "6px", padding: "12px", marginBottom: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span
              className="pill"
              style={{
                background: simulation.status === "exception_required" ? "var(--flag-dim)" : "var(--teal-dim)",
                color: simulation.status === "exception_required" ? "var(--flag)" : "var(--teal)",
              }}
            >
              {simulation.status === "exception_required" ? "Exception Required" : "Valid"}
            </span>
          </div>
          {simulation.status === "exception_required" && (
            <div style={{ marginBottom: "10px" }}>
              <p style={{ fontSize: ".8rem", color: "var(--flag)", marginBottom: "6px" }}>
                No fully compliant reassignment exists — the following faculty would need temporary extra hours:
              </p>
              <ul style={{ fontSize: ".8rem", color: "var(--paper-dim)", paddingLeft: "1.1rem" }}>
                {Object.entries(simulation.exceptions).map(([facultyId, extra]) => (
                  <li key={facultyId}>
                    {facultyId}: +{extra}h over cap
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div style={{ display: "flex", gap: "8px" }}>
            <button onClick={() => decidePlan("approved")} disabled={isPending} className="btn-primary btn-sm">
              {simulation.status === "exception_required" ? "Approve with Exception" : "Approve & Publish"}
            </button>
            <button onClick={() => decidePlan("rejected")} disabled={isPending} className="btn-ghost btn-sm">
              Reject
            </button>
          </div>
        </div>
      )}

      {status === "pending" && !isMandatoryLeave && (
        <div style={{ display: "flex", gap: "8px" }}>
          <button onClick={() => decide("approved")} disabled={isPending} className="btn-primary btn-sm">
            Approve
          </button>
          <button onClick={() => decide("rejected")} disabled={isPending} className="btn-ghost btn-sm">
            Reject
          </button>
        </div>
      )}
    </div>
  );
}
