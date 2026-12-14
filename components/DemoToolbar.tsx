"use client";

import { useState } from "react";

type DemoRole = "hod" | "faculty" | "coordinator";

export function DemoToolbar({ initialRole }: { initialRole: DemoRole }) {
  const [role, setRole] = useState<DemoRole>(initialRole);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function switchRole(nextRole: DemoRole) {
    if (nextRole === role || pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/demo/switch-role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Couldn't switch roles.");
        setPending(false);
        return;
      }
      setRole(nextRole);
      window.location.href = result.redirectTo;
    } catch {
      setError("Network error. Please try again.");
      setPending(false);
    }
  }

  async function resetDemo() {
    if (pending || !window.confirm("Reset this demo workspace to its original sample data? Your demo changes will be lost. Real department data is not affected.")) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Couldn't reset the demo.");
        setPending(false);
        return;
      }
      window.location.href = result.redirectTo ?? "/dashboard";
    } catch {
      setError("Network error. Please try again.");
      setPending(false);
    }
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
      <span className="pill" style={{ background: "var(--teal-dim)", color: "var(--teal)" }}>DEMO</span>
      <a href="/demo/guide" style={{ fontSize: ".75rem", color: "var(--teal)", textDecoration: "none" }}>Guide</a>
      <label htmlFor="demo-role" style={{ fontSize: ".72rem", color: "var(--paper-dim)" }}>View as</label>
      <select
        id="demo-role"
        value={role}
        disabled={pending}
        onChange={(event) => switchRole(event.target.value as DemoRole)}
        style={{ maxWidth: "132px", padding: ".35rem .5rem", fontSize: ".78rem", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--panel)", color: "var(--paper)" }}
      >
        <option value="hod">HOD</option>
        <option value="faculty">Faculty</option>
        <option value="coordinator">Coordinator</option>
      </select>
      <button type="button" className="btn-ghost btn-sm" onClick={resetDemo} disabled={pending}>
        {pending ? "Working…" : "Reset demo"}
      </button>
      {error && <span role="alert" style={{ width: "100%", color: "var(--flag)", fontSize: ".72rem" }}>{error}</span>}
    </div>
  );
}
