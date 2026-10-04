"use client";

import { useState, useTransition } from "react";
import { runFacultyCopilot, type CopilotKind } from "@/lib/ai/copilotActions";
import { exportAndUpload } from "@/lib/exports/actions";
import type { LessonPlan, Quiz, Assignment, PptOutline } from "@/lib/ai/schemas";

const KIND_LABELS: Record<CopilotKind, string> = {
  lesson_plan: "Lesson Plan",
  quiz: "Quiz",
  assignment: "Assignment",
  ppt_outline: "Presentation Outline",
};

type AnyResult = LessonPlan | Quiz | Assignment | PptOutline;

export function CopilotForm() {
  const [kind, setKind] = useState<CopilotKind>("lesson_plan");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnyResult | null>(null);

  function handleSubmit(formData: FormData) {
    setError(null);
    setResult(null);
    startTransition(async () => {
      const response = await runFacultyCopilot(kind, formData);
      if ("error" in response) setError(response.error);
      else setResult(response.data);
    });
  }

  return (
    <div>
      <div className="card panel" style={{ marginBottom: "1.5rem" }}>
        <div className="field">
          <label>What do you need?</label>
          <select value={kind} onChange={(e) => setKind(e.target.value as CopilotKind)}>
            {Object.entries(KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <form action={handleSubmit}>
          <div className="field">
            <label>Topic</label>
            <input name="topic" required placeholder="e.g. Database normalization" />
          </div>
          {kind === "lesson_plan" && (
            <div className="field">
              <label>Duration (minutes)</label>
              <input name="duration" type="number" defaultValue={50} />
            </div>
          )}
          {kind === "quiz" && (
            <div className="field">
              <label>Number of questions</label>
              <input name="count" type="number" defaultValue={10} />
            </div>
          )}
          {kind === "assignment" && (
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
              <input name="withRubric" type="checkbox" defaultChecked style={{ accentColor: "var(--teal)" }} />
              Include a detailed grading rubric
            </label>
          )}
          {kind === "ppt_outline" && (
            <div className="field">
              <label>Number of slides</label>
              <input name="slideCount" type="number" defaultValue={10} />
            </div>
          )}
          <button type="submit" disabled={isPending} className="btn-primary">
            {isPending ? "Generating…" : `Generate ${KIND_LABELS[kind]}`}
          </button>
        </form>
        {error && (
          <p style={{ color: "var(--flag)", fontSize: ".85rem", marginTop: "1rem" }}>
            {error} — the AI Copilot needs a Groq API key configured to work; nothing was generated.
          </p>
        )}
      </div>

      {result && (
        <div className="card panel">
          <DownloadBar kind={kind} result={result} />
          <ResultView kind={kind} result={result} />
        </div>
      )}
    </div>
  );
}

function DownloadBar({ kind, result }: { kind: CopilotKind; result: AnyResult }) {
  const [isExporting, startExport] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleDownload() {
    setError(null);
    startExport(async () => {
      const response = await exportAndUpload(kind, result);
      if ("error" in response) {
        setError(response.error);
        return;
      }
      const link = document.createElement("a");
      link.href = response.downloadUrl;
      link.download = response.fileName;
      link.click();
    });
  }

  return (
    <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginBottom: "1rem" }}>
      {error && <p style={{ color: "var(--flag)", fontSize: ".8rem", alignSelf: "center" }}>{error}</p>}
      <button onClick={handleDownload} disabled={isExporting} className="btn-primary btn-sm">
        {isExporting ? "Preparing…" : `Download ${kind === "ppt_outline" ? "PPTX" : "PDF"}`}
      </button>
    </div>
  );
}

function ResultView({ kind, result }: { kind: CopilotKind; result: AnyResult }) {
  if (kind === "lesson_plan") {
    const plan = result as LessonPlan;
    return (
      <div>
        <h3>{plan.title}</h3>
        <p style={{ fontSize: ".82rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>{plan.durationMinutes} minutes</p>
        <p style={{ fontSize: ".84rem", fontWeight: 500, marginBottom: "6px" }}>Objectives</p>
        <ul style={{ fontSize: ".84rem", color: "var(--paper-dim)", paddingLeft: "1.2rem", marginBottom: "1rem" }}>
          {plan.objectives.map((o, i) => (
            <li key={i}>{o}</li>
          ))}
        </ul>
        {plan.sections.map((s, i) => (
          <div key={i} style={{ marginBottom: "12px" }}>
            <p style={{ fontSize: ".84rem", fontWeight: 500 }}>
              {s.heading} <span style={{ color: "var(--paper-dim)", fontWeight: 400 }}>({s.minutes} min)</span>
            </p>
            <p style={{ fontSize: ".82rem", color: "var(--paper-dim)" }}>{s.content}</p>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "quiz") {
    const quiz = result as Quiz;
    return (
      <div>
        <h3>{quiz.title}</h3>
        {quiz.questions.map((q, i) => (
          <div key={i} style={{ marginBottom: "1rem", borderTop: "1px solid var(--line)", paddingTop: "10px" }}>
            <p style={{ fontSize: ".85rem", marginBottom: "6px" }}>
              {i + 1}. {q.question} <span className="pill hold" style={{ marginLeft: "6px" }}>{q.difficulty}</span>
            </p>
            <ul style={{ fontSize: ".82rem", color: "var(--paper-dim)", paddingLeft: "1.2rem" }}>
              {q.options.map((opt, oi) => (
                <li key={oi} style={{ color: oi === q.correctAnswerIndex ? "var(--teal)" : undefined }}>
                  {opt}
                  {oi === q.correctAnswerIndex ? " ✓" : ""}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "assignment") {
    const assignment = result as Assignment;
    return (
      <div>
        <h3>{assignment.title}</h3>
        <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", whiteSpace: "pre-line", marginBottom: "1rem" }}>
          {assignment.instructions}
        </p>
        <p style={{ fontSize: ".84rem", fontWeight: 500, marginBottom: "6px" }}>Rubric</p>
        <table>
          <tbody>
            {assignment.rubric.map((r, i) => (
              <tr key={i}>
                <td>{r.criterion}</td>
                <td className="center">{r.maxPoints} pts</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const outline = result as PptOutline;
  return (
    <div>
      <h3>{outline.title}</h3>
      {outline.slides.map((s, i) => (
        <div key={i} style={{ marginBottom: "12px", borderTop: "1px solid var(--line)", paddingTop: "10px" }}>
          <p style={{ fontSize: ".85rem", fontWeight: 500, marginBottom: "6px" }}>
            Slide {i + 1}: {s.title}
          </p>
          <ul style={{ fontSize: ".82rem", color: "var(--paper-dim)", paddingLeft: "1.2rem" }}>
            {s.bullets.map((b, bi) => (
              <li key={bi}>{b}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
