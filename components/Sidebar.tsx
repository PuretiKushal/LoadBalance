"use client";

import { usePathname } from "next/navigation";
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
}: {
  items: NavItem[];
  fullName: string;
  roleLabel: string;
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
        {items.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className={`side-link ${pathname.startsWith(item.href) ? "active" : ""}`}
          >
            <span className="ic">{item.icon}</span>
            {item.label}
            {!!item.badge && <span className="side-badge">{item.badge}</span>}
          </a>
        ))}
      </div>
      <div className="sidebar-bottom">
        <div className="sidebar-user">
          <div className="avatar">{initials}</div>
          <div className="who">
            <b>{fullName}</b>
            <span>{roleLabel}</span>
          </div>
        </div>
        <form action={signOut}>
          <button className="sidebar-signout" type="submit">
            Sign out →
          </button>
        </form>
      </div>
    </aside>
  );
}
