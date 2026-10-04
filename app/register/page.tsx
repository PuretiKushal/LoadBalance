"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { registerHod, registerFaculty } from "@/lib/auth/actions";
import { BackgroundEffects } from "@/components/BackgroundEffects";

type HodResult = { error?: string; success?: boolean; accessCode?: string };
type FacultyResult = { error?: string; success?: boolean; departmentName?: string };

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn-primary" style={{ width: "100%" }}>
      {pending ? "Creating account…" : label}
    </button>
  );
}

function Field({ name, label, type = "text" }: { name: string; label: string; type?: string }) {
  return (
    <div className="field">
      <label>{label}</label>
      <input name={name} type={type} required />
    </div>
  );
}

export default function RegisterPage() {
  const [role, setRole] = useState<"hod" | "faculty">("hod");
  const [hodState, hodAction] = useFormState<HodResult, FormData>(
    async (_prev, formData) => (await registerHod(formData)) ?? {},
    {}
  );
  const [facultyState, facultyAction] = useFormState<FacultyResult, FormData>(
    async (_prev, formData) => (await registerFaculty(formData)) ?? {},
    {}
  );

  return (
    <>
      <BackgroundEffects />
      <main style={{ position: "relative", zIndex: 2, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "6.5rem 2rem 3rem" }}>
        <div style={{ width: "100%", maxWidth: "420px" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.2rem", textAlign: "center", marginBottom: "1.6rem" }}>
            Register for Load<span style={{ color: "var(--teal)", fontWeight: 400 }}>Balance</span>
          </h1>

          <div style={{ display: "flex", gap: "4px", background: "color-mix(in srgb, var(--paper) 4%, transparent)", border: "1px solid var(--line)", borderRadius: "6px", padding: "4px", marginBottom: "1.4rem" }}>
            <button type="button" onClick={() => setRole("hod")} className={role === "hod" ? "btn-primary role-tab" : "btn-ghost role-tab"} style={{ flex: 1, border: "none" }}>
              HOD
            </button>
            <button type="button" onClick={() => setRole("faculty")} className={role === "faculty" ? "btn-primary role-tab" : "btn-ghost role-tab"} style={{ flex: 1, border: "none" }}>
              Faculty
            </button>
          </div>

          {role === "hod" ? (
            hodState.success ? (
              <div className="card panel" style={{ textAlign: "center" }}>
                <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "8px" }}>Your department access code</p>
                <p style={{ fontFamily: "var(--font-mono)", fontSize: "1.6rem", fontWeight: 600, letterSpacing: ".14em", color: "var(--teal)", marginBottom: "12px" }}>
                  {hodState.accessCode}
                </p>
                <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1.2rem" }}>
                  Share this with your faculty — out of the app. Anyone who registers with it is added to your
                  department automatically.
                </p>
                <a href="/dashboard" className="btn-primary" style={{ width: "100%" }}>
                  Continue to dashboard
                </a>
              </div>
            ) : (
              <form action={hodAction} className="card panel">
                <Field name="fullName" label="Full name" />
                <Field name="departmentName" label="Department" />
                <Field name="email" label="College email" type="email" />
                <Field name="password" label="Password" type="password" />
                {hodState.error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{hodState.error}</p>}
                <SubmitButton label="Create HOD account" />
              </form>
            )
          ) : facultyState.success ? (
            <div className="card panel" style={{ textAlign: "center" }}>
              <p style={{ fontSize: ".85rem", color: "var(--paper-dim)", marginBottom: "1.2rem" }}>
                Registered — your department was set to <b style={{ color: "var(--paper)" }}>{facultyState.departmentName}</b> from
                your access code.
              </p>
              <a href="/my-schedule" className="btn-primary" style={{ width: "100%" }}>
                Continue
              </a>
            </div>
          ) : (
            <form action={facultyAction} className="card panel">
              <div className="field">
                <label>Department access code</label>
                <input name="accessCode" required placeholder="e.g. CS-4471" />
                <p style={{ fontSize: ".73rem", color: "var(--paper-dim)", marginTop: "6px" }}>
                  Get this from your HOD — your department is set automatically from it.
                </p>
              </div>
              <Field name="fullName" label="Full name" />
              <div className="field">
                <label>Designation</label>
                <select name="designation" required defaultValue="">
                  <option value="" disabled>
                    Choose…
                  </option>
                  <option value="professor">Professor</option>
                  <option value="associate_professor">Associate Professor</option>
                  <option value="assistant_professor">Assistant Professor</option>
                </select>
                <p style={{ fontSize: ".73rem", color: "var(--paper-dim)", marginTop: "6px" }}>
                  Sets your weekly workload cap (10h / 16h / 20h respectively).
                </p>
              </div>
              <Field name="email" label="College email" type="email" />
              <Field name="password" label="Password" type="password" />
              {facultyState.error && <p style={{ color: "var(--flag)", fontSize: ".85rem", marginBottom: "1rem" }}>{facultyState.error}</p>}
              <SubmitButton label="Create faculty account" />
            </form>
          )}

          <p style={{ textAlign: "center", marginTop: "1rem", fontSize: ".85rem", color: "var(--paper-dim)" }}>
            Already have an account? <a href="/login" style={{ color: "var(--teal)", fontWeight: 500 }}>Sign in</a>
          </p>
        </div>
      </main>
    </>
  );
}
