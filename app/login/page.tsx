"use client";

import { useState } from "react";
import { BackgroundEffects } from "@/components/BackgroundEffects";

export default function LoginPage() {
  const [role, setRole] = useState<"hod" | "faculty">("hod");
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  // A plain fetch() to a Route Handler, not a Server Action. We proved
  // through direct browser inspection that the session cookie from
  // signInWithPassword() inside a useFormState-bound Server Action never
  // actually reached the browser — only orphaned PKCE artifacts did. This
  // sidesteps that mechanism entirely: the browser's own fetch() handles
  // Set-Cookie from a plain JSON API response the standard way it always
  // has, and window.location.href is a real navigation afterward.
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(undefined);
    setPending(true);
    const formData = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          password: formData.get("password"),
          role,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error ?? "Sign in failed");
        setPending(false);
        return;
      }
      window.location.href = data.redirectTo;
    } catch {
      setError("Network error — is the server running?");
      setPending(false);
    }
  }

  return (
    <>
      <BackgroundEffects />
      <main style={{ position: "relative", zIndex: 2, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "6.5rem 2rem 3rem" }}>
        <div style={{ width: "100%", maxWidth: "420px" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.2rem", textAlign: "center", marginBottom: "1.6rem" }}>
            Sign in to Load<span style={{ color: "var(--teal)", fontWeight: 400 }}>Balance</span>
          </h1>

          <div style={{ display: "flex", gap: "4px", background: "color-mix(in srgb, var(--paper) 4%, transparent)", border: "1px solid var(--line)", borderRadius: "6px", padding: "4px", marginBottom: "1.4rem" }}>
            <button type="button" onClick={() => setRole("hod")} className={role === "hod" ? "btn-primary role-tab" : "btn-ghost role-tab"} style={{ flex: 1, border: "none" }}>
              HOD
            </button>
            <button type="button" onClick={() => setRole("faculty")} className={role === "faculty" ? "btn-primary role-tab" : "btn-ghost role-tab"} style={{ flex: 1, border: "none" }}>
              Faculty
            </button>
          </div>

          <form onSubmit={handleSubmit} className="card panel">
            <div className="field">
              <label>Email</label>
              <input name="email" type="email" required />
            </div>
            <div className="field">
              <label>Password</label>
              <input name="password" type="password" required />
            </div>
            {error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{error}</p>}
            <button type="submit" disabled={pending} className="btn-primary" style={{ width: "100%" }}>
              {pending ? "Signing in…" : `Sign in as ${role === "hod" ? "HOD" : "Faculty"}`}
            </button>
          </form>

          <p style={{ textAlign: "center", marginTop: "1rem", fontSize: ".85rem", color: "var(--paper-dim)" }}>
            New here? <a href="/register" style={{ color: "var(--teal)", fontWeight: 500 }}>Create an account</a>
          </p>
        </div>
      </main>
    </>
  );
}
