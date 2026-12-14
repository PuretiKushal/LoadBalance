import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function DemoGuidePage() {
  const profile = await getCurrentProfile();
  if (!profile?.department_id) redirect("/login");

  const supabase = await createClient();
  const { data: department } = await supabase
    .from("departments")
    .select("is_demo")
    .eq("id", profile.department_id)
    .maybeSingle();
  if (!department?.is_demo) redirect("/dashboard");

  const role = profile.role === "hod" || profile.role === "admin"
    ? "hod"
    : profile.is_coordinator ? "coordinator" : "faculty";

  const steps = role === "hod"
    ? [
        { title: "Review the workload", detail: "The dashboard starts with sample faculty workloads, including an overloaded faculty member.", href: "/dashboard", action: "Open dashboard" },
        { title: "Review a timetable proposal", detail: "A sample optimizer proposal is already waiting. Compare the old and proposed assignments, then approve or reject it.", href: "/schedule#simulation", action: "Open simulation" },
        { title: "Handle a faculty request", detail: "A sample leave request is waiting for review. Approve or reject it to see the request workflow.", href: "/leave", action: "Review requests" },
        { title: "Check demo notifications", detail: "The demo includes a pending leave request and a timetable proposal notification. Use the role switcher to explore the Faculty and Coordinator views.", href: "/notifications", action: "Open notifications" },
      ]
    : role === "coordinator"
      ? [
          { title: "Open your section timetable", detail: "The coordinator view shows the full section schedule, not just your own teaching periods.", href: "/coordinator", action: "Open coordinator view" },
          { title: "Generate a circulation copy", detail: "Use the PDF action to create a shareable timetable for your section.", href: "/coordinator", action: "Open PDF action" },
          { title: "Explore the faculty timetable", detail: "Coordinator accounts also have a normal faculty schedule. Use the header role switcher to return to HOD or Faculty workflows.", href: "/my-schedule", action: "Open faculty schedule" },
        ]
      : [
          { title: "Check your timetable and workload", detail: "Your faculty account has a preloaded weekly schedule and workload summary.", href: "/my-schedule", action: "Open my schedule" },
          { title: "Submit a request", detail: "Open My Requests to explore the faculty request form. Your submissions are isolated to this demo.", href: "/my-leave", action: "Open my requests" },
          { title: "Check notifications", detail: "See sample timetable and request notifications. Switching to HOD lets you review the pending leave request.", href: "/notifications", action: "Open notifications" },
        ];

  return (
    <AppShell role={profile.role} fullName={profile.full_name} isCoordinator={profile.is_coordinator}>
      <div className="topbar">
        <div>
          <h1>Guided demo</h1>
          <p>Explore the real LoadBalance workflows using a disposable sample department.</p>
        </div>
      </div>
      <div className="card panel" style={{ maxWidth: "820px", marginBottom: "1.25rem" }}>
        <h3>You're in a safe demo workspace</h3>
        <p style={{ color: "var(--paper-dim)", fontSize: ".85rem", marginTop: "6px" }}>
          Changes here affect only this demo session. Use the role switcher in the top bar to move between HOD, Faculty and Coordinator. Reset demo restores the original sample data.
        </p>
      </div>
      <div style={{ maxWidth: "820px", display: "grid", gap: "1rem" }}>
        {steps.map((step, index) => (
          <div className="card panel" key={step.title}>
            <div style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
              <span className="pill" style={{ background: "var(--teal-dim)", color: "var(--teal)" }}>{String(index + 1).padStart(2, "0")}</span>
              <div style={{ flex: 1 }}>
                <h3>{step.title}</h3>
                <p style={{ color: "var(--paper-dim)", fontSize: ".85rem", margin: "6px 0 12px" }}>{step.detail}</p>
                <a className="btn-ghost btn-sm" href={step.href}>{step.action} →</a>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
