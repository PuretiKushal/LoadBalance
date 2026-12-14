import { requireRole } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/AppShell";
import { NotificationList } from "./NotificationList";

export default async function NotificationsPage() {
  const profile = await requireRole(["hod", "admin", "faculty"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, event_type, payload, created_at, read_at")
    .eq("channel", "in_app")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;

  return (
    <AppShell role={profile.role} fullName={profile.full_name} isCoordinator={profile.is_coordinator}>
      <div className="topbar">
        <div>
          <h1>Notifications</h1>
          <p>Timetable updates and request decisions, all in one place.</p>
        </div>
      </div>
      <NotificationList notifications={data ?? []} />
    </AppShell>
  );
}
