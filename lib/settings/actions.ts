"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";

const nameSchema = z.object({ fullName: z.string().min(1, "Name can't be empty") });

export async function updateFullName(formData: FormData) {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };

  const parsed = nameSchema.safeParse({ fullName: formData.get("fullName") });
  if (!parsed.success) return { error: parsed.error.errors[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data.fullName }).eq("id", profile.id);
  if (error) return { error: error.message };

  revalidatePath("/settings");
  return { success: true };
}

const designationSchema = z.object({
  designation: z.enum(["professor", "associate_professor", "assistant_professor"]),
});

export async function updateDesignation(formData: FormData) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "faculty") return { error: "Only faculty have a designation" };

  const parsed = designationSchema.safeParse({ designation: formData.get("designation") });
  if (!parsed.success) return { error: "Choose a valid designation" };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ designation: parsed.data.designation }).eq("id", profile.id);
  if (error) return { error: error.message };

  revalidatePath("/settings");
  return { success: true };
}
