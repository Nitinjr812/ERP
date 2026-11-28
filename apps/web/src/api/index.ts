// Real API client. Every page talks to the Node/MongoDB backend only through this file.
import type {
  Activity, Customer, CustomerInput, CustomerRow, DashboardData, DesignInput, DesignRecord, InvoiceInput, InvoiceRow,
  LedgerRow, PayMethod, PaymentInput, ReportData, SessionUser, Settings, StageInput, StockInput, StockItem, SupplierInput,
  SupplierPayment, SupplierRow, Supplier, MovementRow, UserInput, UserRow, Role,
} from "./types";

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: "include",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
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
    login: (email: string, password: string) => post<SessionUser>("/auth/login", { email, password }),
    me: () => get<SessionUser>("/auth/me"),
    logout: () => post<void>("/auth/logout"),
    forgotPassword: (email: string) => post<void>("/auth/forgot-password", { email }),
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
  },
  settings: {
    get: () => get<Settings>("/settings"),
    save: (v: Partial<Settings>) => put<Settings>("/settings", v),
  },
  stock: {
    list: () => get<StockItem[]>("/stock"),
    categories: () => get<string[]>("/stock-categories"),
    addCategory: (name: string) => post<string>("/stock-categories", { name }),
    create: (v: StockInput) => post<StockItem>("/stock", v),
    update: (id: string, v: Omit<StockInput, "openingQty">) => put<void>(`/stock/${id}`, v),
    move: (id: string, v: { kind: "in" | "out"; qty: number; note?: string; override?: { reason: string } }) => post<void>(`/stock/${id}/move`, v),
    movements: () => get<MovementRow[]>("/stock-movements"),
  },
  invoices: {
    list: () => get<InvoiceRow[]>("/invoices"),
    get: (id: string) => get<InvoiceRow>(`/invoices/${id}`),
    create: (v: InvoiceInput) => post<InvoiceRow>("/invoices", v),
    update: (id: string, v: InvoiceInput) => put<InvoiceRow>(`/invoices/${id}`, v),
    confirm: (id: string, override?: { reason: string }) => post<InvoiceRow>(`/invoices/${id}/confirm`, { override }),
    cancel: (id: string) => post<InvoiceRow>(`/invoices/${id}/cancel`),
    addPayment: (id: string, v: { amount: number; date: string; method: PayMethod; note?: string }) => post<void>(`/invoices/${id}/payments`, v),
    returnItems: (id: string, v: { lines: { itemId: string; qty: number }[]; note?: string }) => post<void>(`/invoices/${id}/returns`, v),
  },
  users: {
    list: () => get<UserRow[]>("/users"),
    create: (v: UserInput) => post<void>("/users", v),
    update: (id: string, v: { name: string; role: Role; active: boolean }, _byId?: string) => put<void>(`/users/${id}`, v),
  },
  access: {
    get: () => get<Record<string, Role[]>>("/access"),
    save: (rules: Record<string, Role[]>) => put<Record<string, Role[]>>("/access", rules),
  },
  activity: { list: () => get<Activity[]>("/activity") },
  reports: { data: () => get<ReportData>("/reports/data") },
};
