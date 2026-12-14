"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markAllNotificationsRead, markNotificationRead } from "./actions";

type NotificationItem = {
  id: string;
  event_type: string;
  payload: unknown;
  created_at: string;
  read_at: string | null;
};

function notificationText(eventType: string) {
  switch (eventType) {
    case "TIMETABLE_CHANGED":
      return {
        title: "Your timetable has been updated",
        detail: "A newly approved department timetable includes your sessions.",
        href: "/my-schedule",
        action: "View timetable",
      };
    case "REQUEST_SUBMITTED":
      return {
        title: "A new faculty request needs review",
        detail: "A faculty member submitted a request for your department.",
        href: "/leave",
        action: "Review request",
      };
    case "REQUEST_APPROVED":
      return {
        title: "Your request was approved",
        detail: "Your HOD approved your request.",
        href: "/my-leave",
        action: "View request",
      };
    case "REQUEST_REJECTED":
      return {
        title: "Your request was reviewed",
        detail: "Your HOD did not approve your request.",
        href: "/my-leave",
        action: "View request",
      };
    default:
      return {
        title: eventType.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
        detail: "There's an update in your LoadBalance account.",
        href: "/notifications",
        action: "Open",
      };
  }
}

export function NotificationList({ notifications }: { notifications: NotificationItem[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function markRead(id: string) {
    setError("");
    setPendingId(id);
    startTransition(async () => {
      const result = await markNotificationRead(id);
      if (result.error) setError(result.error);
      else router.refresh();
      setPendingId(null);
    });
  }

  function markAllRead() {
    setError("");
    setPendingId("all");
    startTransition(async () => {
      const result = await markAllNotificationsRead();
      if (result.error) setError(result.error);
      else router.refresh();
      setPendingId(null);
    });
  }

  const unreadCount = notifications.filter((item) => !item.read_at).length;

  return (
    <section className="card panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <h3 style={{ marginBottom: "4px" }}>Inbox</h3>
          <p style={{ color: "var(--paper-dim)", fontSize: ".8rem" }}>
            {unreadCount} unread · Showing the latest {notifications.length}
          </p>
        </div>
        {unreadCount > 0 && (
          <button className="btn-ghost btn-sm" type="button" onClick={markAllRead} disabled={pending}>
            {pendingId === "all" ? "Marking…" : "Mark all as read"}
          </button>
        )}
      </div>

      {error && <p role="alert" style={{ color: "var(--flag)", fontSize: ".82rem", marginTop: "1rem" }}>{error}</p>}

      {notifications.length === 0 ? (
        <div style={{ padding: "2.5rem 1rem", textAlign: "center" }}>
          <div style={{ fontSize: "2rem", marginBottom: ".5rem" }}>♧</div>
          <h3>No notifications yet</h3>
          <p style={{ color: "var(--paper-dim)", fontSize: ".85rem" }}>
            Timetable updates and request decisions will appear here.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: ".65rem", marginTop: "1.25rem" }}>
          {notifications.map((item) => {
            const content = notificationText(item.event_type);
            return (
              <article
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "1rem",
                  padding: "1rem",
                  border: "1px solid var(--line)",
                  borderRadius: "8px",
                  background: item.read_at ? "transparent" : "var(--teal-dim)",
                }}
              >
                <span aria-hidden="true" style={{ color: item.read_at ? "var(--paper-dim)" : "var(--teal)", fontSize: "1.1rem" }}>
                  {item.read_at ? "○" : "●"}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: ".75rem", flexWrap: "wrap" }}>
                    <b style={{ fontSize: ".9rem" }}>{content.title}</b>
                    <time dateTime={item.created_at} style={{ color: "var(--paper-dim)", fontSize: ".72rem" }}>
                      {new Date(item.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </time>
                  </div>
                  <p style={{ color: "var(--paper-dim)", fontSize: ".82rem", margin: ".35rem 0 .65rem" }}>{content.detail}</p>
                  <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                    <a href={content.href} style={{ color: "var(--teal)", fontSize: ".78rem", textDecoration: "none" }}>
                      {content.action} →
                    </a>
                    {!item.read_at && (
                      <button
                        type="button"
                        onClick={() => markRead(item.id)}
                        disabled={pending}
                        style={{ border: 0, padding: 0, background: "none", color: "var(--paper-dim)", cursor: "pointer", font: "inherit", fontSize: ".78rem" }}
                      >
                        {pendingId === item.id ? "Saving…" : "Mark as read"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
