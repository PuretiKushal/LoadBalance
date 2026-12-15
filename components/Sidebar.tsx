"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { signOut } from "@/lib/auth/actions";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  badge?: number;
}

export function Sidebar({
  items,
  fullName,
  roleLabel,
  activeHref,
  onNavigate,
  footerAction,
}: {
  items: NavItem[];
  fullName: string;
  roleLabel: string;
  activeHref?: string;
  onNavigate?: (href: string) => void;
  footerAction?: ReactNode;
}) {
  const pathname = usePathname();
  const initials = fullName
    .replace(/^(Dr\.|Prof\.)\s*/, "")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");

  return (
    <aside className="sidebar">
      <div>
        {items.map((item) =>
          onNavigate ? (
            <button
              key={item.href}
              type="button"
              onClick={() => onNavigate(item.href)}
              className={`side-link ${activeHref === item.href ? "active" : ""}`}
            >
              <span className="ic">{item.icon}</span>
              {item.label}
              {!!item.badge && <span className="side-badge">{item.badge}</span>}
            </button>
          ) : (
            <a
              key={item.href}
              href={item.href}
              className={`side-link ${pathname.startsWith(item.href) ? "active" : ""}`}
            >
              <span className="ic">{item.icon}</span>
              {item.label}
              {!!item.badge && <span className="side-badge">{item.badge}</span>}
            </a>
          )
        )}
      </div>
      <div className="sidebar-bottom">
        <div className="sidebar-user">
          <div className="avatar">{initials}</div>
          <div className="who">
            <b>{fullName}</b>
            <span>{roleLabel}</span>
          </div>
        </div>
        {footerAction ?? (
          <form action={signOut}>
            <button className="sidebar-signout" type="submit">
              Sign out →
            </button>
          </form>
        )}
      </div>
    </aside>
  );
}
