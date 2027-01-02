// Real API client. Every page talks to the Node/MongoDB backend only through this file.
import type {
  Activity, Customer, CustomerInput, CustomerRow, DashboardData, DesignInput, DesignRecord, InvoiceInput, InvoiceRow,
  LedgerRow, PayMethod, PaymentInput, ReportData, SessionUser, Settings, StageInput, StockInput, StockItem, SupplierInput,
  SupplierPayment, SupplierRow, Supplier, MovementRow, UserInput, UserRow, Role,
  AttDay, AttEntry, AttMe, AttMonth, Branch, BranchInput, EmployeeInput, EmployeeRow,
  CashBook, CashEntry, CashInput, Purchase, PurchaseDetail, PurchaseInput, StockStatement,
} from "./types";
import { branchHeader } from "../lib/branch";

const uploads = new Map<string, Promise<string>>();
/** Starts sending a picked photo in the background. */
export function preUpload(data: string) {
  const p = req<{ url: string }>("POST", "/uploads", { photo: data }).then((r) => r.url).catch(() => { uploads.delete(data); return data; }); // on failure the photo travels with the form instead
  uploads.set(data, p);
}
/** Replaces photos in a form by the links they were already uploaded to. */
async function withLinks(v: unknown): Promise<unknown> {
  if (typeof v === "string") return uploads.get(v) ?? v;
  if (Array.isArray(v)) return Promise.all(v.map(withLinks));
  if (v && typeof v === "object") return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await withLinks(x)])));
  return v;
}

export interface EntryInput { amount: number; date: string; note?: string; method?: PayMethod; cash?: boolean }
async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (body !== undefined && path !== "/uploads") body = await withLinks(body);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: "include",
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(branchHeader() ? { "X-Branch-Id": branchHeader() } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/auth/me" && path !== "/auth/login") window.dispatchEvent(new Event("erp:unauthorized"));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Something went wrong. Try again.");
  return data as T;
}
const get = <T,>(p: string) => req<T>("GET", p);
const post = <T,>(p: string, b?: unknown) => req<T>("POST", p, b ?? {});
const put = <T,>(p: string, b: unknown) => req<T>("PUT", p, b);

export const api = {
  auth: {
    login: (login: string, password: string) => post<SessionUser>("/auth/login", { login, password }),
    me: () => get<SessionUser>("/auth/me"),
    logout: () => post<void>("/auth/logout"),
    forgotPassword: (email: string) => post<{ emailEnabled: boolean }>("/auth/forgot-password", { email }),
    options: () => get<{ emailReset: boolean }>("/auth/options"),
    resetPassword: (token: string, password: string) => post<void>("/auth/reset-password", { token, password }),
    changePassword: (_id: string, current: string, next: string) => post<void>("/auth/change-password", { current, next }),
  },
  dashboard: { get: () => get<DashboardData>("/dashboard") },

  customers: {
    list: () => get<CustomerRow[]>("/customers"),
    get: (id: string) => get<{ customer: Customer; invoices: InvoiceRow[]; totals: { totalSales: number; paid: number; outstanding: number } }>(`/customers/${id}`),
    create: (v: CustomerInput) => post<Customer>("/customers", v),
    update: (id: string, v: CustomerInput) => put<Customer>(`/customers/${id}`, v),
    remove: (id: string) => req<void>("DELETE", `/customers/${id}`),
  },
  suppliers: {
    list: () => get<SupplierRow[]>("/suppliers"),
    categories: () => get<string[]>("/supplier-categories"),
    addCategory: (name: string) => post<string>("/supplier-categories", { name }),
    get: (id: string) => get<{ supplier: Supplier; ledger: LedgerRow[]; payments: SupplierPayment[]; totals: { work: number; paid: number; outstanding: number } }>(`/suppliers/${id}`),
    create: (v: SupplierInput) => post<Supplier>("/suppliers", v),
    update: (id: string, v: SupplierInput) => put<Supplier>(`/suppliers/${id}`, v),
    addPayment: (id: string, v: PaymentInput) => post<void>(`/suppliers/${id}/payments`, v),
  },
  entries: {
    addGot: (supplierId: string, v: EntryInput) => post<void>(`/suppliers/${supplierId}/got`, v),
    editGot: (id: string, v: EntryInput) => put<void>(`/supplier-entries/${id}`, v),
    removeGot: (id: string) => req<void>("DELETE", `/supplier-entries/${id}`),
    editPayment: (id: string, v: EntryInput) => put<void>(`/supplier-payments/${id}`, v),
    removePayment: (id: string) => req<void>("DELETE", `/supplier-payments/${id}`),
    cleanup: (v: { what: string; from: string; to: string; dryRun: boolean }) => post<{ count: number }>("/cleanup", v),
  },
  designs: {
    list: () => get<DesignRecord[]>("/designs"),
    get: (id: string) => get<DesignRecord>(`/designs/${id}`),
    create: (v: DesignInput) => post<DesignRecord>("/designs", v),
    update: (id: string, v: DesignInput) => put<void>(`/designs/${id}`, v),
    addPhoto: (id: string, photo: string) => post<void>(`/designs/${id}/photos`, { photo }),
    saveStage: (id: string, stageId: string, v: StageInput) => put<void>(`/designs/${id}/stages/${stageId}`, v),
    confirmStage: (id: string, stageId: string) => post<void>(`/designs/${id}/stages/${stageId}/confirm`),
    cancelWork: (id: string, stageId: string) => post<void>(`/designs/${id}/stages/${stageId}/cancel-work`),
    addCustomStage: (id: string, name: string) => post<void>(`/designs/${id}/stages`, { name }),
    finalize: (id: string, qty: number) => post<void>(`/designs/${id}/final-stock`, { qty }),
    removeStage: (id: string, stageId: string) => req<void>("DELETE", `/designs/${id}/stages/${stageId}`),
    remove: (id: string) => req<void>("DELETE", `/designs/${id}`),
  },
  purchases: {
    list: () => get<Purchase[]>("/purchases"),
    get: (id: string) => get<PurchaseDetail>(`/purchases/${id}`),
    create: (v: PurchaseInput) => post<Purchase>("/purchases", v),
    addPayment: (id: string, v: { amount: number; date: string; method: string; note?: string }) => post<void>(`/purchases/${id}/payments`, v),
    cancel: (id: string) => post<void>(`/purchases/${id}/cancel`),
    update: (id: string, v: { date: string; notes?: string; items: { id: string; qty: number; rate: number }[] }) => put<void>(`/purchases/${id}`, v),
    remove: (id: string) => req<void>("DELETE", `/purchases/${id}`),
  },
  cashbook: {
    range: (from: string, to: string) => get<CashBook>(`/cashbook?from=${from}&to=${to}`),
    add: (v: CashInput) => post<CashEntry>("/cashbook", v),
    update: (id: string, v: CashInput) => put<void>(`/cashbook/${id}`, v),
    remove: (id: string) => req<void>("DELETE", `/cashbook/${id}`),
  },
  settings: {
    get: () => get<Settings>("/settings"),
    save: (v: Partial<Settings>) => put<Settings>("/settings", v),
  },
  stock: {
    list: () => get<StockItem[]>("/stock"),
    statement: (id: string, from?: string, to?: string) => get<StockStatement>(`/stock/${id}/statement${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}` : ""}`),
    categories: () => get<string[]>("/stock-categories"),
    addCategory: (name: string) => post<string>("/stock-categories", { name }),
    create: (v: StockInput) => post<StockItem>("/stock", v),
    update: (id: string, v: Omit<StockInput, "openingQty">) => put<void>(`/stock/${id}`, v),
    move: (id: string, v: { kind: "in" | "out"; qty: number; note?: string; override?: { reason: string } }) => post<void>(`/stock/${id}/move`, v),
    movements: () => get<MovementRow[]>("/stock-movements"),
    /** Every movement, for reports that work out opening balances. */
    allMovements: () => get<MovementRow[]>("/stock-movements?all=1"),
  },
  invoices: {
    list: () => get<InvoiceRow[]>("/invoices"),
    get: (id: string) => get<InvoiceRow>(`/invoices/${id}`),
    create: (v: InvoiceInput) => post<InvoiceRow>("/invoices", v),
    update: (id: string, v: InvoiceInput) => put<InvoiceRow>(`/invoices/${id}`, v),
    confirm: (id: string, override?: { reason: string }) => post<InvoiceRow>(`/invoices/${id}/confirm`, { override }),
    cancel: (id: string) => post<InvoiceRow>(`/invoices/${id}/cancel`),
    addPayment: (id: string, v: { amount: number; date: string; method: PayMethod; note?: string }) => post<void>(`/invoices/${id}/payments`, v),
    remove: (id: string) => req<void>("DELETE", `/invoices/${id}`),
    returnItems: (id: string, v: { lines: { itemId: string; qty: number }[]; note?: string }) => post<void>(`/invoices/${id}/returns`, v),
  },
  users: {
    list: () => get<UserRow[]>("/users"),
    create: (v: UserInput) => post<void>("/users", v),
    update: (id: string, v: { name: string; role: Role; active: boolean; branchId?: string; username?: string }, _byId?: string) => put<void>(`/users/${id}`, v),
    setPassword: (id: string, password: string) => put<void>(`/users/${id}/password`, { password }),
  },
  branches: {
    list: () => get<Branch[]>("/branches"),
    create: (v: BranchInput) => post<Branch>("/branches", v),
    update: (id: string, v: BranchInput & { active: boolean }) => put<Branch>(`/branches/${id}`, v),
  },
  employees: {
    list: () => get<EmployeeRow[]>("/employees"),
    create: (v: EmployeeInput) => post<EmployeeRow>("/employees", v),
    update: (id: string, v: Omit<EmployeeInput, "login"> & { active: boolean }) => put<void>(`/employees/${id}`, v),
    setLogin: (id: string, v: { username?: string; password: string; role?: string }) => put<void>(`/employees/${id}/login`, v),
  },
  attendance: {
    day: (date: string) => get<AttDay>(`/attendance?date=${date}`),
    saveDay: (date: string, entries: AttEntry[]) => put<void>("/attendance", { date, entries }),
    month: (month: string) => get<AttMonth>(`/attendance/month?month=${month}`),
    me: (month: string) => get<AttMe>(`/attendance/me?month=${month}`),
    checkIn: () => post<AttMe>("/attendance/check-in"),
    checkOut: () => post<AttMe>("/attendance/check-out"),
  },
  access: {
    get: () => get<Record<string, Role[]>>("/access"),
    save: (rules: Record<string, Role[]>) => put<Record<string, Role[]>>("/access", rules),
  },
  activity: { list: () => get<Activity[]>("/activity") },
  reports: { data: () => get<ReportData>("/reports/data") },
};
