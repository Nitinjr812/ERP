import type { Role } from "../api/types";

export const ROLES: Role[] = ["Super Admin", "Manager", "Accountant", "Stock Manager", "Staff"];
export const DEFAULT_RULES: Record<string, Role[]> = {
  "customers.delete": ["Super Admin", "Manager"],
  "suppliers.pay": ["Super Admin", "Manager", "Accountant"],
  "suppliers.categories": ["Super Admin", "Manager"],
  "designs.edit": ["Super Admin", "Manager", "Staff"],
  "designs.finalize": ["Super Admin", "Manager", "Stock Manager"],
  "stock.manage": ["Super Admin", "Manager", "Stock Manager"],
  "stock.override": ["Super Admin", "Manager"],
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
  "purchases.create": ["Super Admin", "Manager", "Accountant", "Stock Manager"],
  "cashbook.view": ["Super Admin", "Manager", "Accountant"],
  "cashbook.manage": ["Super Admin", "Manager", "Accountant"],
  "employees.view": ["Super Admin", "Manager", "Accountant"],
  "employees.manage": ["Super Admin", "Manager"],
  "attendance.view": ["Super Admin", "Manager", "Accountant"],
  "attendance.mark": ["Super Admin", "Manager"],
  "attendance.self": ["Super Admin", "Manager", "Accountant", "Stock Manager", "Staff"],
};
export const PERM_LABELS: Record<string, string> = {
  "customers.delete": "Delete customers", "suppliers.pay": "Record supplier payments", "suppliers.categories": "Manage supplier categories",
  "designs.edit": "Edit designs and stages", "designs.finalize": "Confirm final stock for a design", "stock.manage": "Add, edit and move stock",
  "stock.override": "Authorize negative stock (stock page)", "billing.create": "Create and edit draft bills", "billing.confirm": "Confirm invoices",
  "billing.cancel": "Cancel invoices", "billing.payment": "Record invoice payments", "billing.return": "Record sales returns",
  "billing.override": "Authorize negative stock (invoice confirm)", "reports.view": "View reports", "reports.export": "Download reports",
  "settings.manage": "Change settings", "users.manage": "Manage users and permissions",
  "branches.manage": "Create and edit branches", "designs.delete": "Delete a design or one of its stages", "purchases.create": "Record purchases (adds stock)",
  "cashbook.view": "See the cash book", "cashbook.manage": "Add and edit cash book entries", "employees.view": "See the employee list", "employees.manage": "Add and edit employees and their logins",
  "attendance.view": "See everyone's attendance", "attendance.mark": "Mark attendance for employees", "attendance.self": "Check in and out for yourself",
};

// UI-level gating. The backend (Phase B) must enforce every rule again. Super Admin always has access.
let rules: Record<string, Role[]> = structuredClone(DEFAULT_RULES);
const subs = new Set<() => void>();
export const getRules = () => rules;
export const setRules = (r: Record<string, Role[]>) => { rules = r; subs.forEach((f) => f()); };
export const onRules = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const can = (role: Role | undefined, perm: string) => !!role && (role === "Super Admin" || (rules[perm] ?? []).includes(role));
