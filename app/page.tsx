import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { LandingPage } from "@/components/LandingPage";

export default async function RootPage() {
  const profile = await getCurrentProfile();

  // Logged in → straight to the app. Logged out → the real marketing
  // landing page (previously a separate static index.html) lives here now.
  if (profile) redirect(profile.role === "faculty" ? "/my-schedule" : "/dashboard");

  return <LandingPage />;
}
