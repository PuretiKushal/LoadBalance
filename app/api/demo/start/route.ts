import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { seedDemoWorkspace } from "@/lib/demo/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: current } = await supabase.auth.getUser();
  if (current.user) {
    return NextResponse.json({ redirectTo: "/dashboard" }, { status: 200 });
  }

  const forwarded = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipHash = createHash("sha256")
    .update(`${process.env.DEMO_RATE_LIMIT_SALT ?? process.env.SUPABASE_SERVICE_ROLE_KEY}:${forwarded}`)
    .digest("hex");
  const admin = createServiceRoleClient() as any;
  const { error: limitError } = await admin.rpc("claim_demo_launch", { p_ip_hash: ipHash });
  if (limitError) {
    const limited = /limit reached/i.test(limitError.message);
    return NextResponse.json(
      { error: limited ? "Too many demo sessions from this network. Please try again in an hour." : "Demo mode is temporarily unavailable." },
      { status: limited ? 429 : 503 }
    );
  }

  const { error: cleanupError } = await admin.rpc("cleanup_expired_demo_workspaces");
  if (cleanupError) return NextResponse.json({ error: "Demo mode is temporarily unavailable." }, { status: 503 });

  const email = `demo-${randomUUID()}@example.com`;
  const password = randomBytes(32).toString("base64url");
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { demo_account: true, full_name: "Demo HOD" },
    app_metadata: { demo_mode: true },
  });
  if (createError || !created.user) {
    return NextResponse.json({ error: "Couldn't start the demo. Please try again." }, { status: 503 });
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json({ error: "Couldn't establish the demo session. Please try again." }, { status: 503 });
  }

  try {
    await seedDemoWorkspace(created.user.id, email);
    return NextResponse.json({ success: true, redirectTo: "/dashboard" });
  } catch (error) {
    await supabase.auth.signOut();
    await admin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Couldn't prepare the demo workspace." },
      { status: 500 }
    );
  }
}
