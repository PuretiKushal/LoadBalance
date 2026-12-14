import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/rbac";

export async function NotificationBell() {
  const profile = await getCurrentProfile();
  if (!profile) return null;

  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", profile.id)
    .eq("channel", "in_app")
    .is("read_at", null);

  const unread = count ?? 0;

  return (
    <Link
      href="/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "38px",
        height: "38px",
        border: "1px solid var(--line)",
        borderRadius: "8px",
        color: "var(--paper)",
        textDecoration: "none",
        fontSize: "1.15rem",
      }}
    >
      🔔
      {unread > 0 && (
        <span
          style={{
            position: "absolute",
            top: "-5px",
            right: "-5px",
            minWidth: "18px",
            height: "18px",
            padding: "0 4px",
            borderRadius: "999px",
            display: "grid",
            placeItems: "center",
            background: "var(--flag)",
            color: "#fff",
            fontSize: ".65rem",
            fontWeight: 700,
          }}
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
