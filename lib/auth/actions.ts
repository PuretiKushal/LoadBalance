"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";

function generateAccessCode(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const pick = () => letters[Math.floor(Math.random() * letters.length)];
  const digits = Math.floor(1000 + Math.random() * 8999);
  return `${pick()}${pick()}-${digits}`;
}

const hodRegisterSchema = z.object({
  fullName: z.string().min(1, "Full name is required"),
  departmentName: z.string().min(1, "Department name is required"),
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function registerHod(formData: FormData) {
  const parsed = hodRegisterSchema.safeParse({
    fullName: formData.get("fullName"),
    departmentName: formData.get("departmentName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }
  const { fullName, departmentName, email, password } = parsed.data;

  const supabase = await createClient();

  // 1. Create the auth user.
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
  });
  if (authError || !authData.user) {
    return { error: authError?.message ?? "Could not create account" };
  }

  // 2. profiles.department_id and departments.hod_id reference each other,
  //    so neither can be inserted first with its FK already pointing at the
  //    other. Break the cycle: create the profile with no department yet,
  //    then the department (which can now validly reference the profile),
  //    then link the profile to it.
  const admin = createServiceRoleClient();
  const accessCode = generateAccessCode();

  const { error: profileError } = await admin.from("profiles").insert({
    id: authData.user.id,
    email,
    full_name: fullName,
    role: "hod",
    department_id: null,
  });
  if (profileError) {
    return { error: profileError.message };
  }

  const { data: department, error: deptError } = await admin
    .from("departments")
    .insert({ name: departmentName, hod_id: authData.user.id, access_code: accessCode })
    .select()
    .single();
  if (deptError || !department) {
    return { error: deptError?.message ?? "Could not create department" };
  }

  const { error: linkError } = await admin
    .from("profiles")
    .update({ department_id: department.id })
    .eq("id", authData.user.id);
  if (linkError) {
    return { error: linkError.message };
  }

  return { success: true, accessCode };
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function loginHod(_prevState: unknown, formData: FormData) {
  return login(formData, "hod");
}

export async function loginFaculty(_prevState: unknown, formData: FormData) {
  return login(formData, "faculty");
}

type LoginResult = { error?: string; success?: boolean; redirectTo?: string };

async function login(formData: FormData, expectedRole: "hod" | "faculty"): Promise<LoginResult> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: "Enter a valid email and password" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    return { error: error?.message ?? "Sign in failed" };
  }

  // Service role, deliberately: this check runs immediately after password
  // verification, before the new session's cookies have necessarily round-
  // tripped through the browser. Reading via the anon client here depends on
  // that session already being attached, which is a known fragile edge case
  // right after signInWithPassword() in a server action. We've already
  // authenticated the person with their password above — this is purely an
  // internal "which dashboard do they belong on" check, not new data
  // exposure, so bypassing RLS for just this one lookup is safe.
  const admin = createServiceRoleClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  if (profileError) {
    await supabase.auth.signOut();
    return { error: `Signed in, but couldn't load your profile: ${profileError.message}` };
  }

  if (profile?.role !== expectedRole && !(expectedRole === "hod" && profile?.role === "admin")) {
    await supabase.auth.signOut();
    return { error: `That account isn't registered as ${expectedRole === "hod" ? "an HOD" : "a faculty member"}.` };
  }

  return { success: true, redirectTo: expectedRole === "hod" ? "/dashboard" : "/my-schedule" };
}

const facultyRegisterSchema = z.object({
  fullName: z.string().min(1, "Full name is required"),
  accessCode: z.string().min(1, "Access code is required"),
  designation: z.enum(["professor", "associate_professor", "assistant_professor"]),
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function registerFaculty(formData: FormData) {
  const parsed = facultyRegisterSchema.safeParse({
    fullName: formData.get("fullName"),
    accessCode: formData.get("accessCode"),
    designation: formData.get("designation"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }
  const { fullName, accessCode, designation, email, password } = parsed.data;

  // Access-code lookup happens against the service-role client because an
  // unauthenticated visitor legitimately needs to resolve a code to a
  // department before they have any session/profile of their own.
  const admin = createServiceRoleClient();
  const { data: department, error: lookupError } = await admin
    .from("departments")
    .select("id, name, is_demo")
    .eq("access_code", accessCode.trim().toUpperCase())
    .single();

  if (lookupError || !department) {
    return { error: "That access code wasn't recognized — check with your HOD and try again." };
  }
  if (department.is_demo) {
    return { error: "Demo workspaces are temporary and cannot accept permanent faculty registrations." };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.signUp({ email, password });
  if (authError || !authData.user) {
    return { error: authError?.message ?? "Could not create account" };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: authData.user.id,
    email,
    full_name: fullName,
    role: "faculty",
    department_id: department.id,
    designation,
  });
  if (profileError) {
    return { error: profileError.message };
  }

  return { success: true, departmentName: department.name };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
