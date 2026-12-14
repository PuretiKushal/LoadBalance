import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { getDemoRoleRedirect, isAuthorizedDemoMember } from "@/lib/demo/policy";

export const dynamic = "force-dynamic";

const schema = z.object({ role: z.enum(["hod", "faculty", "coordinator"]) });

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in to the demo first." }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid demo role." }, { status: 400 });

  const admin = createServiceRoleClient() as any;
  const { data: profile } = await admin.from("profiles").select("id, department_id").eq("id", auth.user.id).maybeSingle();
  if (!profile?.department_id) return NextResponse.json({ error: "This account has no demo workspace." }, { status: 403 });

  const { data: department } = await admin.from("departments").select("id, is_demo").eq("id", profile.department_id).maybeSingle();
  if (!isAuthorizedDemoMember(auth.user, profile, department)) {
    return NextResponse.json({ error: "Role switching is available only inside your own demo workspace." }, { status: 403 });
  }

  const { error } = await admin.rpc("switch_demo_role", {
    p_owner_id: auth.user.id,
    p_role: parsed.data.role,
  });
  if (error) {
    const unavailable = /section is unavailable/i.test(error.message);
    return NextResponse.json(
      { error: unavailable ? "The demo coordinator section is unavailable." : "Couldn't switch demo role. Please try again." },
      { status: unavailable ? 409 : 500 }
    );
  }

  return NextResponse.json({
    success: true,
    redirectTo: getDemoRoleRedirect(parsed.data.role),
  });
}
