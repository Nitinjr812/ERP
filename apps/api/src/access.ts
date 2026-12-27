import { Setting } from "./models.js";

export const ROLES = ["Super Admin", "Manager", "Accountant", "Stock Manager", "Staff"] as const;
export type Role = (typeof ROLES)[number];
export const DEFAULT_RULES: Record<string, Role[]> = {
  "customers.delete": ["Super Admin", "Manager"],
  "suppliers.pay": ["Super Admin", "Manager", "Accountant"],
  "suppliers.categories": ["Super Admin", "Manager"],
  "designs.edit": ["Super Admin", "Manager", "Staff"],
  "designs.finalize": ["Super Admin", "Manager", "Stock Manager"],
  "stock.manage": ["Super Admin", "Manager", "Stock Manager"],
  "stock.override": ["Super Admin", "Manager"],
  "purchases.create": ["Super Admin", "Manager", "Accountant", "Stock Manager"],
  "billing.create": ["Super Admin", "Manager", "Accountant", "Staff"],
  "billing.confirm": ["Super Admin", "Manager", "Accountant"],
  "billing.cancel": ["Super Admin", "Manager"],
  "billing.payment": ["Super Admin", "Manager", "Accountant"],
  "billing.return": ["Super Admin", "Manager", "Accountant"],
  "billing.override": ["Super Admin", "Manager"],
  "reports.view": ["Super Admin", "Manager", "Accountant", "Stock Manager"],
  "reports.export": ["Super Admin", "Manager", "Accountant", "Stock Manager"],
  "settings.manage": ["Super Admin", "Manager"],
  "users.manage": ["Super Admin"],
  "branches.manage": ["Super Admin"],
  "designs.delete": ["Super Admin", "Manager"],
  "cashbook.view": ["Super Admin", "Manager", "Accountant"],
  "cashbook.manage": ["Super Admin", "Manager", "Accountant"],
  "employees.view": ["Super Admin", "Manager", "Accountant"],
  "employees.manage": ["Super Admin", "Manager"],
  "attendance.view": ["Super Admin", "Manager", "Accountant"],
  "attendance.mark": ["Super Admin", "Manager"],
  "attendance.self": ["Super Admin", "Manager", "Accountant", "Stock Manager", "Staff"],
};

let cache: Record<string, Role[]> | null = null;
export async function getRules() {
  // Saved rules are merged over the defaults, so permissions added in a later version work without re-saving.
  if (!cache) cache = { ...structuredClone(DEFAULT_RULES), ...(((await Setting.findById("access"))?.data as Record<string, Role[]>) ?? {}) };
  return cache;
}
export const setRulesCache = (r: Record<string, Role[]> | null) => { cache = r; };
/** Server-side permission check. Super Admin always passes. */
export async function can(role: string, perm: string) {
  return role === "Super Admin" || ((await getRules())[perm] ?? []).includes(role as Role);
}
