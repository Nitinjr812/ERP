export const STAGES = [
  "Grey Fabric", "Printer", "Cutting", "Accessories / Lace", "Embroidery",
  "Manual Work", "Custom Work", "Stitching", "Finishing", "Stock",
] as const;
export type WorkStatus = "Pending" | "In Progress" | "Completed" | "On Hold";

export interface Customer {
  id: string; name: string; phone: string; altPhone?: string; city: string;
  address?: string; business?: string; notes?: string; createdAt: string;
}
export interface CustomerInput { name: string; phone: string; altPhone?: string; city?: string; address?: string; business?: string; notes?: string }
export type CustomerRow = Customer & { totalSales: number; outstanding: number };

export interface Supplier {
  id: string; name: string; category: string; phone: string;
  address?: string; photo?: string; notes?: string; createdAt: string;
}
export interface SupplierInput { name: string; phone: string; category: string; address?: string; photo?: string; notes?: string }
export type SupplierRow = Supplier & { work: number; paid: number; outstanding: number };


export interface LedgerEntry {
  id: string; supplierId: string; designId: string; designNo: string; stageId: string; stage: string; kind?: "purchase" | "manual"; purchaseId?: string;
  date: string; qty: number; rate: number; amount: number; status: "active" | "cancelled"; notes?: string;
}
export type LedgerRow = LedgerEntry & { paid: number; outstanding: number };
export interface SupplierPayment { id: string; supplierId: string; amount: number; date: string; note?: string; ledgerId?: string; method?: PayMethod }
export interface PaymentInput { amount: number; date: string; note?: string; ledgerId?: string }

export interface ProductionStage {
  id: string; name: string; order: number; custom: boolean; required: boolean; final: boolean;
  status: WorkStatus; supplierId?: string; qty?: number; rate?: number; amount?: number;
  startDate?: string; completedDate?: string; notes?: string; updatedBy: string; updatedAt: string;
  photos?: string[]; materials?: { itemId: string; name: string; unit: string; qty: number }[];
}
export interface StageInput {
  status: Exclude<WorkStatus, "Completed">; required: boolean; supplierId?: string;
  qty?: number; rate?: number; startDate?: string; notes?: string;
  photos?: string[]; materials?: { itemId: string; qty: number }[];
}
export interface HistoryEntry { id: string; at: string; by: string; text: string }
export interface DesignRecord {
  id: string; no: string; name: string; description?: string; photos: string[];
  status: "in_process" | "achieved"; qty: number; finalQty?: number; achievedAt?: string;
  stages: ProductionStage[]; history: HistoryEntry[]; createdAt: string; createdBy: string;
}
export interface DesignInput { name: string; description?: string; qty: number; photo?: string }


/** Lightweight design shape used by the dashboard. */
export interface Design {
  id: string; no: string; name: string; status: "in_process" | "achieved";
  stage: string; workStatus: WorkStatus; supplier?: string; qty: number; createdAt: string;
}
export interface SupplierTxn {
  id: string; supplier: string; designNo: string; stage: string; type: "work" | "payment"; amount: number; date: string;
}
export interface Activity { id: string; user: string; text: string; at: string }

export type Role = "Super Admin" | "Manager" | "Accountant" | "Stock Manager" | "Staff";
export interface SessionUser { id: string; name: string; email?: string; username?: string; role: Role; branchId?: string; branchName?: string }

export interface DashboardData {
  stats: {
    customers: number; suppliers: number; designs: number; inProcess: number;
    achieved: number; stockUnits: number; totalSales: number; pendingPayments: number;
  };
  pipeline: { stage: string; count: number }[];
  recentSales: InvoiceRow[];
  recentCustomers: Customer[];
  recentSupplierTxns: SupplierTxn[];
  recentDesigns: Design[];
  pendingWork: Design[];
  lowStock: StockItem[];
  activities: Activity[];
}

// ---- Stock
export interface StockItem {
  id: string; code: string; name: string; category: string; qty: number; unit: string; min: number;
  purchaseRate: number; sellingRate: number; designNo?: string; photo?: string; notes?: string; createdAt: string;
}
export interface StockInput {
  name: string; code: string; category: string; unit: string; min: number; purchaseRate: number; sellingRate: number;
  designNo?: string; photo?: string; notes?: string; openingQty?: number;
}
export type MovementType = "in" | "out" | "sale" | "sale_cancel" | "return" | "production";
export interface StockMovement {
  id: string; itemId: string; type: MovementType; qty: number; date: string; by: string;
  sourceType: string; sourceId: string; note?: string; balanceAfter: number;
}
export type MovementRow = StockMovement & { itemName: string; itemCode: string; unit: string };

// ---- Billing
export interface Tax { id: string; name: string; rate: number; inclusive: boolean }
export interface Settings {
  taxes: Tax[]; company: { name: string; address: string; phone: string };
  units: string[]; lowStockDefault: number; allowNegativeOverride: boolean;
  invoice: { prefix: string; includeYear: boolean; digits: number };
}
export interface InvoiceItem {
  photo?: string; id: string; itemId: string; name: string; code: string; unit: string; qty: number; rate: number; discount: number;
  taxId?: string; taxName?: string; taxRate: number; taxInclusive: boolean;
  gross: number; discountAmt: number; taxable: number; tax: number; total: number;
}
export type PayMethod = "Cash" | "UPI" | "Bank" | "Cheque";
export interface InvoicePayment { id: string; amount: number; date: string; method: PayMethod; note?: string }
export interface SalesReturn { id: string; date: string; by: string; note?: string; lines: { itemId: string; name: string; qty: number; value: number }[]; value: number }
export interface Invoice {
  id: string; no: string; customerId: string; date: string; status: "draft" | "confirmed" | "cancelled";
  items: InvoiceItem[]; subtotal: number; discountTotal: number; taxTotal: number; total: number;
  payments: InvoicePayment[]; returns: SalesReturn[]; notes?: string; createdBy: string;
  confirmedAt?: string; cancelledAt?: string; override?: { by: string; reason: string };
}
export type PayStatus = "Paid" | "Partially Paid" | "Unpaid";
export type InvoiceRow = Invoice & { customer: string; paid: number; returned: number; net: number; outstanding: number; payStatus: PayStatus };
export interface InvoiceInput {
  customerId: string; date: string; notes?: string;
  items: { itemId: string; qty: number; rate: number; discount: number; taxId?: string }[];
}

// ---- Users, access, reports
export type UserRow = SessionUser & { active: boolean; createdAt: string; branchName?: string };

export interface Branch { id: string; name: string; code: string; city?: string; address?: string; phone?: string; active: boolean; createdAt: string }
export interface BranchInput { name: string; code: string; city?: string; address?: string; phone?: string }

export interface EmployeeRow { id: string; name: string; phone?: string; designation?: string; joinDate?: string; notes?: string; active: boolean; createdAt: string; login: { username?: string; email?: string; role: Role; active: boolean } | null }
export interface EmployeeInput { name: string; phone?: string; designation?: string; joinDate?: string; notes?: string; login?: { username: string; password: string; role?: string } }

export type AttStatus = "present" | "absent" | "half_day" | "leave";
export interface AttRecord { status: AttStatus; inAt?: string; outAt?: string; note?: string; source?: "manager" | "self"; markedBy?: string }
export interface AttDayRow { employeeId: string; name: string; designation?: string; phone?: string; active: boolean; record: AttRecord | null }
export interface AttDay { date: string; today: string; rows: AttDayRow[] }
export interface AttSummary { present: number; halfDay: number; absent: number; leave: number; payableDays: number }
export interface AttMonth { month: string; today: string; employees: { id: string; name: string; designation?: string; active: boolean }[]; records: (AttRecord & { employeeId: string; date: string })[]; summary: (AttSummary & { employeeId: string })[] }
export type AttMe = { linked: false } | { linked: true; employee: { id: string; name: string; designation?: string; active: boolean }; today: string; todayRecord: AttRecord | null; records: (AttRecord & { date: string })[]; summary: AttSummary };
export interface AttEntry { employeeId: string; status: AttStatus | null; inTime?: string; outTime?: string; note?: string }
export interface UserInput { name: string; email?: string; username?: string; role: Role; password: string; branchId?: string }
export interface ReportData {
  customers: CustomerRow[]; suppliers: SupplierRow[];
  ledger: (LedgerRow & { supplier: string })[]; payments: (SupplierPayment & { supplier: string })[];
  stock: StockItem[]; movements: MovementRow[]; designs: DesignRecord[]; invoices: InvoiceRow[];
}

export interface PurchaseLine { id: string; itemId: string; name: string; code: string; unit: string; qty: number; rate: number; total: number; photo?: string }
export interface Purchase {
  id: string; no: string; supplierId: string; supplierName?: string; date: string; status: "confirmed" | "cancelled";
  items: PurchaseLine[]; total: number; payments: InvoicePayment[]; paid: number; outstanding: number; notes?: string; createdBy: string; createdAt: string;
}
export interface PurchaseDetail extends Purchase { supplier: { id: string; name: string; phone?: string } | null }
export interface PurchaseLineInput {
  itemId?: string; qty: number; rate: number; photo?: string;
  newItem?: { name: string; code?: string; category: string; unit: string; sellingRate?: number; notes?: string };
}
export interface PurchaseInput { supplierId: string; date: string; notes?: string; items: PurchaseLineInput[]; paid?: { amount: number; method: PayMethod } }

export interface CashEntry {
  id: string; date: string; type: "in" | "out"; amount: number; mode: string; party?: string; partyId?: string; partyType?: "customer" | "supplier"; note?: string;
  source: string; createdBy?: string; balance: number; locked: boolean;
}
export interface CashBook { from: string; to: string; opening: number; totalIn: number; totalOut: number; closing: number; entries: CashEntry[] }
export interface CashInput { type: "in" | "out"; amount: number; date: string; mode: PayMethod; party?: string; note?: string }

export interface StatementLine { id: string; date: string; type: string; particulars: string; ref?: string; qtyIn: number; qtyOut: number; balance: number; by?: string }
export interface StockStatement {
  item: { id: string; code: string; name: string; category: string; unit: string; designNo?: string; photo?: string; notes?: string; purchaseRate: number; sellingRate: number };
  from?: string; to?: string; openingQty: number; totalIn: number; totalOut: number; closingQty: number; currentQty: number; valueCost: number; valueSelling: number; lines: StatementLine[];
}

