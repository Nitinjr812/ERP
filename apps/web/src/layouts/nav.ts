import {
  LayoutDashboard, Users, Truck, BookOpen, Boxes, Receipt, BarChart3, Settings, UserCog,
  type LucideIcon,
} from "lucide-react";

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }

export const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/suppliers", label: "Suppliers", icon: Truck },
  { to: "/designs", label: "Design Book", icon: BookOpen },
  { to: "/stock", label: "Stock", icon: Boxes },
  { to: "/billing", label: "Billing", icon: Receipt },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/users", label: "Users", icon: UserCog },
];

/** Mobile bottom bar: Home, Customers, Design Book, Stock, then More. */
export const MOBILE_PRIMARY = ["/", "/customers", "/designs", "/stock"];
export const MOBILE_MORE = ["/suppliers", "/billing", "/reports", "/settings", "/users"];

export const byPath = (to: string) => NAV.find((n) => n.to === to)!;
