import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { AppShell } from "@/components/AppShell";
import { CoordinatorView } from "./CoordinatorView";

export default async function CoordinatorPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.role !== "faculty" || !profile.is_coordinator) redirect("/my-schedule");

  return (
    <AppShell role="faculty" fullName={profile.full_name} isCoordinator>
      <CoordinatorView />
    </AppShell>
  );
}
