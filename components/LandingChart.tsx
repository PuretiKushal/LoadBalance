"use client";

import { useEffect, useRef, useState } from "react";

const HOURS = [30, 5, 20, 10, 35, 15, 25];
const CAP_MAX = 40;

export function LandingChart() {
  const barsTrackRef = useRef<HTMLDivElement>(null);
  const [thresholdPct, setThresholdPct] = useState(1 - 22 / CAP_MAX);
  const [barHeightsPct, setBarHeightsPct] = useState<number[] | null>(null);

  useEffect(() => {
    // Animate bars in on mount, same as the original prototype's fadeUp.
    const raf = requestAnimationFrame(() => setBarHeightsPct(HOURS.map((h) => (h / CAP_MAX) * 100)));
    return () => cancelAnimationFrame(raf);
  }, []);

  function updateFromClientY(clientY: number) {
    // Measured against bars-track specifically (not the outer chart-inner,
    // which also includes the labels row) so this lines up with exactly the
    // same box the bars' height percentages are drawn against.
    const el = barsTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let pct = (clientY - rect.top) / rect.height;
    pct = Math.max(0.05, Math.min(0.95, pct));
    setThresholdPct(pct);
  }

  const capHours = CAP_MAX * (1 - thresholdPct);
  const overCount = HOURS.filter((h) => h > capHours).length;

  return (
    <div className="chart-zone" onMouseMove={(e) => updateFromClientY(e.clientY)}>
      <div className={`summary-float ${overCount > 0 ? "over" : ""}`}>
        <span className="n">{overCount}</span>
        over the current cap
      </div>
      <div className="chart-inner">
        <div className="bars-track" ref={barsTrackRef}>
          <div className="threshold-line" style={{ top: `${thresholdPct * 100}%` }}>
            <span className="threshold-tag">{Math.round(capHours)}h cap</span>
          </div>
          {HOURS.map((h, i) => (
            <div className="chart-col" key={i}>
              <div
                className={`chart-bar ${h > capHours ? "over" : ""}`}
                style={{ height: `${barHeightsPct ? barHeightsPct[i] : 0}%` }}
              />
            </div>
          ))}
        </div>
        <div className="labels-row">
          {HOURS.map((h, i) => (
            <div className="col-labels" key={i}>
              <span className="bar-val">{h}h</span>
              <span className="col-id">F-{String(i + 1).padStart(2, "0")}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
