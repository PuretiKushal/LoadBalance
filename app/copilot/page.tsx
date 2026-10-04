import { requireRole } from "@/lib/auth/rbac";
import { AppShell } from "@/components/AppShell";
import { CopilotForm } from "./CopilotForm";

export default async function CopilotPage() {
  const profile = await requireRole(["faculty"]);

  return (
    <AppShell role="faculty" fullName={profile.full_name} isCoordinator={profile.is_coordinator}>
      <div className="topbar">
        <div>
          <h1>AI Copilot</h1>
          <p>Lesson plans, quizzes, assignments, and presentation outlines — for your own prep, never touching official records.</p>
        </div>
      </div>
      <div style={{ maxWidth: "700px" }}>
        <CopilotForm />
      </div>
    </AppShell>
  );
}
