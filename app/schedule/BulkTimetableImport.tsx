"use client";

import { useMemo, useState } from "react";
import { importTimetableRows } from "@/lib/scheduling/setup";

type Field = "section" | "course" | "faculty" | "day" | "startTime" | "endTime" | "room";
type ImportRow = Record<Field, string>;
const fields: { key: Field; label: string; required: boolean; aliases: string[] }[] = [
  { key: "section", label: "Section", required: true, aliases: ["section", "class", "section name", "class name"] },
  { key: "course", label: "Course code/name", required: true, aliases: ["course", "course code", "subject", "subject code", "paper"] },
  { key: "faculty", label: "Faculty name/email", required: true, aliases: ["faculty", "faculty name", "teacher", "lecturer", "email", "faculty email"] },
  { key: "day", label: "Day", required: true, aliases: ["day", "weekday", "day of week"] },
  { key: "startTime", label: "Start time", required: true, aliases: ["start", "start time", "from", "period start"] },
  { key: "endTime", label: "End time", required: true, aliases: ["end", "end time", "to", "period end"] },
  { key: "room", label: "Room (optional)", required: false, aliases: ["room", "room name", "classroom", "lab"] },
];

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function guessColumn(headers: string[], aliases: string[]) {
  return headers.findIndex((header) => aliases.includes(header.trim().toLowerCase()));
}

export function BulkTimetableImport() {
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<Field, string>>({
    section: "", course: "", faculty: "", day: "", startTime: "", endTime: "", room: "",
  });
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [validatedCount, setValidatedCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<"validate" | "import" | null>(null);
  const [imported, setImported] = useState<{ count: number; version: number } | null>(null);

  const mappedRows = useMemo<ImportRow[]>(() => data.map((row) => {
    const result = {} as ImportRow;
    for (const field of fields) {
      const index = mapping[field.key] === "" ? -1 : Number(mapping[field.key]);
      result[field.key] = index >= 0 ? row[index] ?? "" : "";
    }
    return result;
  }), [data, mapping]);

  async function readFile(file?: File) {
    setError(null); setIssues([]); setValidatedCount(null); setImported(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please upload a .csv file. Excel workbooks can be saved as CSV before importing.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) { setError("File is too large. Please keep CSV files under 5 MB."); return; }
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) { setError("The CSV needs a header row and at least one timetable row."); return; }
    const nextHeaders = parsed[0].map((value, i) => value || `Column ${i + 1}`);
    const nextMapping = {} as Record<Field, string>;
    for (const field of fields) {
      const index = guessColumn(nextHeaders, field.aliases);
      nextMapping[field.key] = index < 0 ? "" : String(index);
    }
    setHeaders(nextHeaders);
    setData(parsed.slice(1));
    setMapping(nextMapping);
    setFileName(file.name);
  }

  function updateMapping(field: Field, value: string) {
    setMapping((previous) => ({ ...previous, [field]: value }));
    setValidatedCount(null);
    setIssues([]);
  }

  async function validate() {
    setError(null); setIssues([]); setValidatedCount(null);
    const missing = fields.filter((field) => field.required && mapping[field.key] === "");
    if (missing.length) { setError(`Map these required fields first: ${missing.map((field) => field.label).join(", ")}.`); return; }
    setBusy("validate");
    const result = await importTimetableRows(mappedRows, true);
    setBusy(null);
    if (result.error) {
      setIssues(result.error.split("\n").slice(1).filter(Boolean));
      setError(result.error.split("\n")[0]);
      return;
    }
    setValidatedCount(result.count ?? mappedRows.length);
  }

  async function commit() {
    if (validatedCount === null) return;
    setError(null); setBusy("import");
    const result = await importTimetableRows(mappedRows);
    setBusy(null);
    if (result.error) { setError(result.error); setValidatedCount(null); return; }
    setImported({ count: result.count ?? mappedRows.length, version: result.versionNumber ?? 0 });
    setValidatedCount(null);
    setHeaders([]); setData([]); setFileName("");
  }

  return (
    <div className="card panel" style={{ marginTop: "1rem" }}>
      <h3>Import an existing timetable</h3>
      <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: ".8rem" }}>
        Upload a CSV exported from Excel or Google Sheets. Map the columns, validate every assignment against this department, then send it to the same review-and-approval flow used by optimizer simulations. Your published timetable will not be changed.
      </p>
      <div className="field">
        <label>Timetable CSV</label>
        <input type="file" accept=".csv,text/csv" onChange={(event) => readFile(event.target.files?.[0])} />
      </div>
      {fileName && <p style={{ fontSize: ".8rem", color: "var(--paper-dim)", marginBottom: ".8rem" }}>{fileName} · {data.length} data rows</p>}

      {headers.length > 0 && (
        <>
          <h4 style={{ margin: "1rem 0 .6rem" }}>1. Match your columns</h4>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: ".7rem" }}>
            {fields.map((field) => (
              <div className="field" key={field.key} style={{ marginBottom: 0 }}>
                <label>{field.label}{field.required ? " *" : ""}</label>
                <select value={mapping[field.key]} onChange={(event) => updateMapping(field.key, event.target.value)}>
                  <option value="">Do not map</option>
                  {headers.map((header, index) => <option key={index} value={String(index)}>{header}</option>)}
                </select>
              </div>
            ))}
          </div>

          <h4 style={{ margin: "1.2rem 0 .6rem" }}>2. Preview imported rows</h4>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", fontSize: ".8rem" }}>
              <thead><tr>{fields.map((field) => <th key={field.key}>{field.label}</th>)}</tr></thead>
              <tbody>{mappedRows.slice(0, 8).map((row, index) => (
                <tr key={index}>{fields.map((field) => <td key={field.key}>{row[field.key] || "—"}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          {data.length > 8 && <p style={{ fontSize: ".75rem", color: "var(--paper-dim)", marginTop: ".4rem" }}>Showing first 8 of {data.length} rows.</p>}

          <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1rem" }}>
            <button type="button" className="btn-ghost btn-sm" disabled={busy !== null} onClick={validate}>
              {busy === "validate" ? "Validating…" : "Validate all rows"}
            </button>
            <button type="button" className="btn-primary btn-sm" disabled={busy !== null || validatedCount === null} onClick={commit}>
              {busy === "import" ? "Importing…" : `Import ${validatedCount ?? data.length} rows for review`}
            </button>
          </div>
        </>
      )}

      {error && <p style={{ color: "var(--flag)", fontSize: ".84rem", marginTop: ".8rem", whiteSpace: "pre-wrap" }}>{error}</p>}
      {issues.length > 0 && <ul style={{ color: "var(--flag)", fontSize: ".8rem", paddingLeft: "1.2rem", marginTop: ".5rem" }}>{issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
      {validatedCount !== null && <p style={{ color: "var(--teal)", fontSize: ".84rem", marginTop: ".8rem" }}>All {validatedCount} rows passed validation. Nothing has been saved yet; confirm import when ready.</p>}
      {imported && <p style={{ color: "var(--teal)", fontSize: ".84rem", marginTop: ".8rem" }}>Imported {imported.count} timetable entries into draft version {imported.version}. Review it before publishing.</p>}
    </div>
  );
}
