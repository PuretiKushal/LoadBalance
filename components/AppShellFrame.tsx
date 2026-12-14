"use client";

import type { ReactNode } from "react";
import { BackgroundEffects, ThemeToggle } from "@/components/BackgroundEffects";
import { Sidebar, type NavItem } from "@/components/Sidebar";

export function AppShellFrame({
  items,
  fullName,
  roleLabel,
  children,
  activeHref,
  onNavigate,
  headerActions,
  footerAction,
}: {
  items: NavItem[];
  fullName: string;
  roleLabel: string;
  children: ReactNode;
  activeHref?: string;
  onNavigate?: (href: string) => void;
  headerActions?: ReactNode;
  footerAction?: ReactNode;
}) {
  return (
    <>
      <BackgroundEffects />
      <nav className="topnav">
        <div className="logo">
          Load<span>Balance</span>
        </div>
        <div className="nav-right">
          {headerActions}
          <ThemeToggle />
        </div>
      </nav>
      <div id="appShell">
        <Sidebar
          items={items}
          fullName={fullName}
          roleLabel={roleLabel}
          activeHref={activeHref}
          onNavigate={onNavigate}
          footerAction={footerAction}
        />
        <main className="main">{children}</main>
      </div>
    </>
  );
}
