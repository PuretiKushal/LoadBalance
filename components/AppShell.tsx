import { BackgroundEffects, ThemeToggle } from "@/components/BackgroundEffects";
import { Sidebar, type NavItem } from "@/components/Sidebar";
import { NotificationBell } from "@/components/NotificationBell";
import { DemoToolbar } from "@/components/DemoToolbar";
import { createClient } from "@/lib/supabase/server";

const HOD_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "▦" },
  { href: "/schedule", label: "Schedule", icon: "▤" },
  { href: "/leave", label: "Requests", icon: "✎" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

const FACULTY_NAV: NavItem[] = [
  { href: "/my-schedule", label: "My Schedule", icon: "▤" },
  { href: "/my-leave", label: "My Requests", icon: "✎" },
  { href: "/copilot", label: "AI Copilot", icon: "✨" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export async function AppShell({
  role,
  fullName,
  children,
  badges,
  isCoordinator,
}: {
  role: "hod" | "admin" | "faculty";
  fullName: string;
  children: React.ReactNode;
  badges?: Partial<Record<string, number>>;
  /** Faculty member also coordinates a section — spec 5's "dual dashboard":
   * they get an extra nav entry into the Coordinator portal alongside
   * their normal teaching-facing view. */
  isCoordinator?: boolean;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let demoRole: "hod" | "faculty" | "coordinator" | null = null;
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("department_id, role, is_coordinator").eq("id", user.id).maybeSingle();
    if (profile?.department_id) {
      const { data: department } = await supabase.from("departments").select("is_demo").eq("id", profile.department_id).maybeSingle();
      if (department?.is_demo) demoRole = profile.role === "hod" || profile.role === "admin" ? "hod" : profile.is_coordinator ? "coordinator" : "faculty";
    }
  }

  const baseNav = role === "faculty" ? FACULTY_NAV : HOD_NAV;
  const nav =
    role === "faculty" && isCoordinator
      ? [...baseNav.slice(0, 2), { href: "/coordinator", label: "Coordinator View", icon: "▥" }, ...baseNav.slice(2)]
      : baseNav;
  const items = nav.map((item) => ({
    ...item,
    badge: badges?.[item.href],
  }));

  return (
    <>
      <BackgroundEffects />
      <nav className="topnav">
        <div className="logo">
          Load<span>Balance</span>
        </div>
        <div className="nav-right">
          {demoRole && <DemoToolbar initialRole={demoRole} />}
          <NotificationBell />
          <ThemeToggle />
        </div>
      </nav>
      <div id="appShell">
        <Sidebar items={items} fullName={fullName} roleLabel={role === "faculty" ? "Faculty" : "HOD"} />
        <main className="main">{children}</main>
      </div>
    </>
  );
}
