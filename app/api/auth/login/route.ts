import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  role: z.enum(["hod", "faculty"]),
});

// A Route Handler instead of a Server Action, deliberately. We proved
// through direct browser inspection that the session cookie from
// signInWithPassword() inside a useFormState-bound Server Action was never
// actually reaching the browser — only orphaned PKCE artifacts were. Route
// Handlers use a simpler, more standard cookie-response mechanism with none
// of that Server-Action-specific fragility, and it's the pattern Supabase's
// own Next.js App Router examples use for password sign-in.
export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email and password" }, { status: 400 });
  }
  const { email, password, role } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return NextResponse.json({ error: error?.message ?? "Sign in failed" }, { status: 401 });
  }

  const admin = createServiceRoleClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  if (profileError) {
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: `Signed in, but couldn't load your profile: ${profileError.message}` },
      { status: 500 }
    );
  }

  if (profile?.role !== role && !(role === "hod" && profile?.role === "admin")) {
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: `That account isn't registered as ${role === "hod" ? "an HOD" : "a faculty member"}.` },
      { status: 403 }
    );
  }

  return NextResponse.json({
    success: true,
    redirectTo: role === "hod" ? "/dashboard" : "/my-schedule",
  });
}
