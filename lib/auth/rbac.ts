import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/types/database";

export async function getCurrentProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return profile;
}

/**
 * Server Component / Server Action guard. Redirects to /login if not
 * authenticated, or to that role's home if authenticated but not permitted
 * — this is intentionally in addition to RLS, not instead of it: RLS is the
 * real security boundary (enforced at the database no matter what the UI
 * does), this is just what gives people a sane redirect instead of an empty
 * page full of RLS-denied queries.
 */
export async function requireRole(allowed: UserRole[]) {
  const profile = await getCurrentProfile();

  if (!profile) redirect("/login");
  if (!allowed.includes(profile.role)) {
    redirect(profile.role === "faculty" ? "/my-schedule" : "/dashboard");
  }

  return profile;
}
