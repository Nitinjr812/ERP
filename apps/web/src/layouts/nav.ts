import {
  Users, BookOpen, Boxes, Receipt, BarChart3, Settings, UserCog, Contact, CalendarCheck, Building2, Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "../api/types";
import { can } from "../lib/permissions";

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; perm?: string; /** other paths that belong to this entry (it stays highlighted there) */ match?: string[] }
/** Menu entries this role may open (the server enforces the same rules). */
export const canSee = (item: NavItem, role?: Role) => !item.perm || can(role, item.perm);
/** Is this entry the one the current page belongs to? */
export const isActiveItem = (item: NavItem, pathname: string) =>
  (item.match ?? [item.to]).some((p) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(`${p}/`)));

export const NAV: NavItem[] = [
  { to: "/parties", label: "Parties", icon: Users, match: ["/parties", "/customers", "/suppliers"] },
  { to: "/billing", label: "Billing", icon: Receipt },
  { to: "/stock", label: "Stock", icon: Boxes },
  { to: "/designs", label: "Design Book", icon: BookOpen },
  { to: "/cashbook", label: "Cashbook", icon: Wallet, perm: "cashbook.view" },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/employees", label: "Employees", icon: Contact, perm: "employees.view" },
  { to: "/attendance", label: "Attendance", icon: CalendarCheck },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/branches", label: "Branches", icon: Building2, perm: "branches.manage" },
  { to: "/users", label: "Users", icon: UserCog, perm: "users.manage" },
];

/** Phone bottom bar: Parties, Billing, Stock, Design Book, then More (everything else). */
export const MOBILE_PRIMARY = ["/parties", "/billing", "/stock", "/designs"];
export const MOBILE_MORE = ["/cashbook", "/reports", "/employees", "/attendance", "/settings", "/branches", "/users"];

export const byPath = (to: string) => NAV.find((n) => n.to === to)!;
