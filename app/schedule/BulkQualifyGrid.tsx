"use client";

import { useMemo, useState } from "react";
import { bulkQualifyFaculty, type DepartmentSetupSummary } from "@/lib/scheduling/setup";

export function BulkQualifyGrid({ summary }: { summary: DepartmentSetupSummary }) {
  const [sectionId, setSectionId] = useState(summary.sections[0]?.id ?? "");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [savedCount, setSavedCount] = useState<number | null>(null);

  const section = summary.sections.find((s) => s.id === sectionId);

  // Pre-check cells already assigned for this section, matched by name
  // since `qualifications` on the summary is denormalized to display names
  // rather than ids.
  const existingKeys = useMemo(() => {
    if (!section) return new Set<string>();
    const keys = new Set<string>();
    for (const q of summary.qualifications) {
      if (q.sectionName !== section.name) continue;
      const faculty = summary.facultyList.find((f) => f.fullName === q.facultyName);
      const course = summary.courses.find((c) => c.code === q.courseCode);
      if (faculty && course) keys.add(`${faculty.id}:${course.id}`);
    }
    return keys;
  }, [section, summary]);

  function cellKey(facultyId: string, courseId: string) {
    return `${facultyId}:${courseId}`;
  }

  function isChecked(facultyId: string, courseId: string) {
    const key = cellKey(facultyId, courseId);
    return checked.has(key) || existingKeys.has(key);
  }

  function toggle(facultyId: string, courseId: string) {
    const key = cellKey(facultyId, courseId);
    if (existingKeys.has(key)) return; // already saved, nothing to toggle
    const next = new Set(checked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChecked(next);
  }

  async function handleSave() {
    if (checked.size === 0 || !section) return;
    setSubmitting(true);
    setError(undefined);
    const pairs = Array.from(checked).map((key) => {
      const [facultyId, courseId] = key.split(":");
      return { facultyId, courseId };
    });
    const result = await bulkQualifyFaculty({ sectionId: section.id, pairs });
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSavedCount(result.count ?? pairs.length);
    setChecked(new Set());
  }

  if (summary.sections.length === 0 || summary.courses.length === 0 || summary.facultyList.length === 0) {
    return (
      <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>
        Add at least one section, one course, and have faculty registered before bulk-assigning.
      </p>
    );
  }

  return (
    <div className="card panel" style={{ marginTop: "1rem" }}>
      <h3>Bulk assign faculty to courses</h3>
      <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1rem" }}>
        Pick a section, check every faculty/course pairing that applies, save them all at once.
      </p>

      <div className="field" style={{ maxWidth: "300px", marginBottom: "1rem" }}>
        <label>Section</label>
        <select value={sectionId} onChange={(e) => { setSectionId(e.target.value); setChecked(new Set()); setSavedCount(null); }}>
          {summary.sections.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".82rem" }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
              <th style={{ padding: ".4rem", color: "var(--paper-dim)" }}>Course</th>
              {summary.facultyList.map((f) => (
                <th key={f.id} style={{ padding: ".4rem", color: "var(--paper-dim)", fontWeight: 500 }}>
                  {f.fullName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.courses.map((c) => (
              <tr key={c.id} style={{ borderBottom: "1px solid var(--line)" }}>
                <td style={{ padding: ".4rem", whiteSpace: "nowrap" }}>{c.code}</td>
                {summary.facultyList.map((f) => {
                  const already = existingKeys.has(cellKey(f.id, c.id));
                  return (
                    <td key={f.id} style={{ padding: ".4rem", textAlign: "center" }}>
                      <input
                        type="checkbox"
                        checked={isChecked(f.id, c.id)}
                        disabled={already}
                        title={already ? "Already assigned" : undefined}
                        onChange={() => toggle(f.id, c.id)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginTop: "1rem" }}>{error}</p>}
      {savedCount !== null && (
        <p style={{ color: "var(--teal)", fontSize: ".85rem", marginTop: "1rem" }}>
          Saved {savedCount} assignment{savedCount === 1 ? "" : "s"}.
        </p>
      )}

      <button
        type="button"
        className="btn-primary"
        disabled={checked.size === 0 || submitting}
        onClick={handleSave}
        style={{ marginTop: "1rem" }}
      >
        {submitting ? "Saving…" : `Save ${checked.size || ""} assignment${checked.size === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
