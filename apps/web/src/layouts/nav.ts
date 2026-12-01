import {
  LayoutDashboard, Users, Truck, BookOpen, Boxes, Receipt, BarChart3, Settings, UserCog, Contact, CalendarCheck, Building2,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "../api/types";
import { can } from "../lib/permissions";

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; perm?: string }
/** Menu entries this role may open (the server enforces the same rules). */
export const canSee = (item: NavItem, role?: Role) => !item.perm || can(role, item.perm);

export const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/suppliers", label: "Suppliers", icon: Truck },
  { to: "/designs", label: "Design Book", icon: BookOpen },
  { to: "/stock", label: "Stock", icon: Boxes },
  { to: "/billing", label: "Billing", icon: Receipt },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/employees", label: "Employees", icon: Contact, perm: "employees.view" },
  { to: "/attendance", label: "Attendance", icon: CalendarCheck },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/branches", label: "Branches", icon: Building2, perm: "branches.manage" },
  { to: "/users", label: "Users", icon: UserCog, perm: "users.manage" },
];

/** Mobile bottom bar: Home, Customers, Design Book, Stock, then More. */
export const MOBILE_PRIMARY = ["/", "/customers", "/designs", "/stock"];
export const MOBILE_MORE = ["/suppliers", "/billing", "/reports", "/employees", "/attendance", "/settings", "/branches", "/users"];

export const byPath = (to: string) => NAV.find((n) => n.to === to)!;
