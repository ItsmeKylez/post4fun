import { Film, KeyRound, LayoutDashboard, Users, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** Modules that exist and work in Milestone 1. */
export const ACTIVE_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/media", label: "Media Library", icon: Film },
  { href: "/accounts", label: "Accounts", icon: KeyRound },
  { href: "/workspace", label: "Workspace", icon: Users },
];

/** Planned modules, shown as non-interactive so nothing looks like a working feature. */
export const PLANNED_NAV: { label: string; milestone: string }[] = [
  { label: "Universal Publisher", milestone: "M3" },
  { label: "Publishing Calendar", milestone: "M3" },
  { label: "PE Carousel Studio", milestone: "M4" },
  { label: "Video Manager", milestone: "M5" },
];
