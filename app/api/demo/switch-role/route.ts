import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { getDemoRoleProfileUpdate, getDemoRoleRedirect, isAuthorizedDemoMember } from "@/lib/demo/policy";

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
  if (!isAuthorizedDemoMember(auth.user, profile, department)) return NextResponse.json({ error: "Role switching is available only inside your own demo workspace." }, { status: 403 });

  let coordinatorSectionId: string | null = null;
  if (parsed.data.role === "coordinator") {
    const { data: section } = await admin.from("sections").select("id").eq("department_id", department.id).order("name").limit(1).maybeSingle();
    if (!section) return NextResponse.json({ error: "The demo coordinator section is unavailable." }, { status: 409 });
    coordinatorSectionId = section.id;
  }

  const update = {
    role: parsed.data.role === "hod" ? "hod" : "faculty",
    is_coordinator: parsed.data.role === "coordinator",
    coordinator_section_id: coordinatorSectionId,
  };
  const { error: updateError } = await admin.from("profiles").update(update).eq("id", auth.user.id);
  if (updateError) return NextResponse.json({ error: "Couldn't switch demo role. Please try again." }, { status: 500 });

  if (parsed.data.role === "hod") {
    const { error } = await admin.from("departments").update({ hod_id: auth.user.id }).eq("id", department.id);
    if (error) return NextResponse.json({ error: "Role switched, but the HOD assignment couldn't be refreshed." }, { status: 500 });
    await admin.from("sections").update({ coordinator_id: null }).eq("coordinator_id", auth.user.id).eq("department_id", department.id);
  } else if (parsed.data.role === "coordinator") {
    await admin.from("sections").update({ coordinator_id: auth.user.id }).eq("id", coordinatorSectionId);
  } else {
    await admin.from("sections").update({ coordinator_id: null }).eq("coordinator_id", auth.user.id).eq("department_id", department.id);
  }

  return NextResponse.json({
    success: true,
    redirectTo: getDemoRoleRedirect(parsed.data.role),
  });
}
