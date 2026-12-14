import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { seedDemoWorkspace } from "@/lib/demo/seed";
import { isAuthorizedDemoMember } from "@/lib/demo/policy";

export const dynamic = "force-dynamic";

export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in to the demo first." }, { status: 401 });

  const admin = createServiceRoleClient() as any;
  const { data: profile } = await admin.from("profiles").select("id, email, department_id").eq("id", auth.user.id).maybeSingle();
  if (!profile?.department_id) return NextResponse.json({ error: "This account has no demo workspace." }, { status: 403 });

  const { data: department } = await admin.from("departments").select("id, is_demo").eq("id", profile.department_id).maybeSingle();
  if (!isAuthorizedDemoMember(auth.user, profile, department)) return NextResponse.json({ error: "Reset is available only inside your own demo workspace." }, { status: 403 });

  const { error: resetError } = await admin.rpc("reset_demo_department", {
    p_department_id: department.id,
    p_owner_id: auth.user.id,
  });
  if (resetError) return NextResponse.json({ error: "Couldn't reset this demo workspace. No real department data was changed." }, { status: 500 });

  try {
    await seedDemoWorkspace(auth.user.id, profile.email ?? auth.user.email ?? "demo@example.com", true);
    return NextResponse.json({ success: true, redirectTo: "/dashboard" });
  } catch (error) {
    // seedDemoWorkspace rolls back its partial tenant. The signed-in owner is
    // detached by that rollback, so the UI must not continue into a broken
    // dashboard; ask the visitor to start a fresh isolated session.
    console.error("Demo reset rebuild failed:", error);
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: "Your previous demo was safely cleared, but the sample workspace could not be rebuilt. Please start a new demo session." },
      { status: 503 }
    );
  }
}
