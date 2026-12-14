"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function markNotificationRead(notificationId: string) {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };
  if (!UUID_PATTERN.test(notificationId)) return { error: "Invalid notification" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("user_id", profile.id)
    .eq("channel", "in_app")
    .is("read_at", null);

  if (error) return { error: "Could not update this notification" };
  revalidatePath("/notifications");
  return { success: true };
}

export async function markAllNotificationsRead() {
  const profile = await getCurrentProfile();
  if (!profile) return { error: "Not signed in" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", profile.id)
    .eq("channel", "in_app")
    .is("read_at", null);

  if (error) return { error: "Could not mark notifications as read" };
  revalidatePath("/notifications");
  return { success: true };
}
