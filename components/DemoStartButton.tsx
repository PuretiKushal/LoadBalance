"use client";

import { useState } from "react";

export function DemoStartButton({ className = "btn-primary" }: { className?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startDemo() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/demo/start", { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Couldn't start the demo.");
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
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: "6px" }}>
      <button type="button" onClick={startDemo} disabled={pending} className={className}>
        {pending ? "Preparing your workspace…" : "Explore interactive demo →"}
      </button>
      {error && <span role="alert" style={{ color: "var(--flag)", fontSize: ".75rem" }}>{error}</span>}
    </span>
  );
}
