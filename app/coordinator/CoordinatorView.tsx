"use client";

import { useEffect, useState, useTransition } from "react";
import { getCoordinatorSectionView, generateCirculationPdf } from "@/lib/coordinator/actions";

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type SectionView = Awaited<ReturnType<typeof getCoordinatorSectionView>>;

export function CoordinatorView() {
  const [view, setView] = useState<SectionView | null>(null);
  const [loading, setLoading] = useState(true);
  const [isExporting, startExport] = useTransition();
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    getCoordinatorSectionView().then((result) => {
      setView(result);
      setLoading(false);
    });
  }, []);

  function handleDownload() {
    setExportError(null);
    startExport(async () => {
      const result = await generateCirculationPdf();
      if (!result.ok) {
        setExportError(result.error);
        return;
      }
      const link = document.createElement("a");
      link.href = result.downloadUrl;
      link.download = result.fileName;
      link.click();
    });
  }

  if (loading) return <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>Loading…</p>;
  if (view && !view.ok) return <p style={{ color: "var(--flag)", fontSize: ".85rem" }}>{view.error}</p>;
  if (!view) return null;

  const sortedCells = [...view.cells].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>{view.sectionName} — Coordinator View</h1>
          <p>{view.planVersionNumber ? `Published plan v${view.planVersionNumber}` : "No published plan yet"}</p>
        </div>
        <div className="topbar-controls">
          <button onClick={handleDownload} disabled={isExporting || !view.planVersionNumber} className="btn-primary">
            {isExporting ? "Preparing…" : "Generate Circulation Copy (PDF)"}
          </button>
        </div>
      </div>
      {exportError && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{exportError}</p>}

      <div className="card panel">
        <h3>Full Section Timetable</h3>
        {sortedCells.length === 0 ? (
          <p style={{ fontSize: ".85rem", color: "var(--paper-dim)" }}>No published timetable yet for this section.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th>Time</th>
                <th>Course</th>
                <th>Faculty</th>
                <th>Room</th>
              </tr>
            </thead>
            <tbody>
              {sortedCells.map((c, i) => (
                <tr key={i}>
                  <td>{DAY_NAMES[c.dayOfWeek]}</td>
                  <td style={{ fontFamily: "var(--font-mono)", fontSize: ".72rem", color: "var(--paper-dim)" }}>
                    {c.startTime}–{c.endTime}
                  </td>
                  <td>
                    {c.slotType === "break" ? (
                      <span style={{ color: "var(--paper-dim)" }}>Break</span>
                    ) : (
                      `${c.courseCode ?? ""} ${c.courseName ?? ""}`.trim()
                    )}
                  </td>
                  <td style={{ color: "var(--paper-dim)" }}>{c.facultyName ?? "—"}</td>
                  <td style={{ color: "var(--paper-dim)" }}>{c.roomName ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
