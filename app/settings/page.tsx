import { requireRole } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/AppShell";
import { NameForm, DesignationForm } from "./SettingsForm";

export default async function SettingsPage() {
  const profile = await requireRole(["hod", "admin", "faculty"]);
  const supabase = await createClient();

  const { data: department } = profile.department_id
    ? await supabase.from("departments").select("name, access_code").eq("id", profile.department_id).single()
    : { data: null };

  return (
    <AppShell
      role={profile.role}
      fullName={profile.full_name}
      isCoordinator={profile.role === "faculty" ? profile.is_coordinator : undefined}
    >
      <div className="topbar">
        <div>
          <h1>Settings</h1>
          <p>Account and department preferences</p>
        </div>
      </div>

      <div className="card panel" style={{ maxWidth: "480px", marginBottom: "1.5rem" }}>
        <h3>Profile</h3>
        <NameForm currentName={profile.full_name} />
      </div>

      {profile.role === "faculty" && (
        <div className="card panel" style={{ maxWidth: "480px", marginBottom: "1.5rem" }}>
          <h3>Designation</h3>
          <DesignationForm currentDesignation={profile.designation} />
        </div>
      )}

      {department && (
        <div className="card panel" style={{ maxWidth: "480px" }}>
          <h3>Department</h3>
          <div className="field">
            <label>Department name</label>
            <input value={department.name} disabled />
          </div>
          {(profile.role === "hod" || profile.role === "admin") && (
            <div className="field">
              <label>Access code</label>
              <input value={department.access_code} disabled />
              <p style={{ fontSize: ".73rem", color: "var(--paper-dim)", marginTop: "6px" }}>
                Share this with faculty — out of the app — so they can self-register into your department.
              </p>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
