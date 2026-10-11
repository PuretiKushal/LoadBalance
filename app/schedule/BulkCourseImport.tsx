"use client";

import { useState } from "react";
import { parseCoursesAsCsv, parseCoursesWithAiAction, bulkCreateCourses } from "@/lib/scheduling/setup";

type Row = {
  code: string;
  name: string;
  type: "theory" | "lab";
  requiredHours: number;
  sessionsPerWeek: number;
};

export function BulkCourseImport() {
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [parsing, setParsing] = useState<"csv" | "ai" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [doneCount, setDoneCount] = useState<number | null>(null);

  async function handleParse(mode: "csv" | "ai") {
    setError(undefined);
    setDoneCount(null);
    setParsing(mode);
    const result =
      mode === "csv" ? await parseCoursesAsCsv(rawText) : await parseCoursesWithAiAction(rawText);
    setParsing(null);
    if (result.error || !result.courses) {
      setError(result.error ?? "Parsing failed");
      return;
    }
    setRows(result.courses);
  }

  function updateRow(i: number, field: keyof Row, value: string) {
    if (!rows) return;
    const next = [...rows];
    const row = { ...next[i] };
    if (field === "requiredHours" || field === "sessionsPerWeek") {
      (row[field] as number) = Number(value) || 0;
    } else if (field === "type") {
      row.type = value === "lab" ? "lab" : "theory";
    } else {
      (row[field] as string) = value;
    }
    next[i] = row;
    setRows(next);
  }

  function removeRow(i: number) {
    if (!rows) return;
    setRows(rows.filter((_, idx) => idx !== i));
  }

  async function handleConfirm() {
    if (!rows || rows.length === 0) return;
    setError(undefined);
    setSubmitting(true);
    const result = await bulkCreateCourses(rows);
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setDoneCount(result.count ?? rows.length);
    setRows(null);
    setRawText("");
  }

  return (
    <div className="card panel" style={{ marginTop: "1rem" }}>
      <h3>Bulk add courses</h3>
      <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
        Paste a clean list (<code>code, name, type, hours/session, sessions/week</code> — one per
        line) and parse it instantly with no AI needed, or paste anything messier — an old
        timetable, a spreadsheet dump, plain text — and let AI structure it. Either way, review and
        edit every row below before anything is actually added.
      </p>

      <textarea
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        rows={6}
        placeholder={"CS301, Data Structures, theory, 1, 3\nCS302L, Data Structures Lab, lab, 2, 1\n\n...or just paste a messy list and use \"Parse with AI\" instead."}
        style={{
          width: "100%",
          background: "var(--ink-2)",
          border: "1px solid var(--line)",
          borderRadius: "6px",
          padding: ".7rem",
          color: "var(--paper)",
          fontFamily: "var(--font-mono)",
          fontSize: ".82rem",
          marginBottom: ".8rem",
          resize: "vertical",
        }}
      />

      <div style={{ display: "flex", gap: ".6rem", marginBottom: "1rem" }}>
        <button
          type="button"
          className="btn-ghost btn-sm"
          disabled={!rawText.trim() || parsing !== null}
          onClick={() => handleParse("csv")}
        >
          {parsing === "csv" ? "Parsing…" : "Parse as CSV (no AI)"}
        </button>
        <button
          type="button"
          className="btn-ghost btn-sm"
          disabled={!rawText.trim() || parsing !== null}
          onClick={() => handleParse("ai")}
        >
          {parsing === "ai" ? "Parsing…" : "Parse with AI"}
        </button>
      </div>

      {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{error}</p>}
      {doneCount !== null && (
        <p style={{ color: "var(--teal)", fontSize: ".85rem", marginBottom: "1rem" }}>
          Added {doneCount} course{doneCount === 1 ? "" : "s"}.
        </p>
      )}

      {rows && rows.length > 0 && (
        <div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".82rem" }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--paper-dim)", borderBottom: "1px solid var(--line)" }}>
                  <th style={{ padding: ".4rem" }}>Code</th>
                  <th style={{ padding: ".4rem" }}>Name</th>
                  <th style={{ padding: ".4rem" }}>Type</th>
                  <th style={{ padding: ".4rem" }}>Hrs/session</th>
                  <th style={{ padding: ".4rem" }}>Sessions/wk</th>
                  <th style={{ padding: ".4rem" }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: ".3rem" }}>
                      <input value={row.code} onChange={(e) => updateRow(i, "code", e.target.value)} style={{ width: "90px" }} />
                    </td>
                    <td style={{ padding: ".3rem" }}>
                      <input value={row.name} onChange={(e) => updateRow(i, "name", e.target.value)} style={{ width: "100%" }} />
                    </td>
                    <td style={{ padding: ".3rem" }}>
                      <select value={row.type} onChange={(e) => updateRow(i, "type", e.target.value)}>
                        <option value="theory">theory</option>
                        <option value="lab">lab</option>
                      </select>
                    </td>
                    <td style={{ padding: ".3rem" }}>
                      <input
                        type="number"
                        value={row.requiredHours}
                        onChange={(e) => updateRow(i, "requiredHours", e.target.value)}
                        style={{ width: "60px" }}
                      />
                    </td>
                    <td style={{ padding: ".3rem" }}>
                      <input
                        type="number"
                        value={row.sessionsPerWeek}
                        onChange={(e) => updateRow(i, "sessionsPerWeek", e.target.value)}
                        style={{ width: "60px" }}
                      />
                    </td>
                    <td style={{ padding: ".3rem" }}>
                      <button type="button" className="btn-ghost btn-sm" onClick={() => removeRow(i)}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            className="btn-primary"
            disabled={submitting || rows.length === 0}
            onClick={handleConfirm}
            style={{ marginTop: "1rem" }}
          >
            {submitting ? "Adding…" : `Add ${rows.length} course${rows.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
    </div>
  );
}
