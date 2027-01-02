import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { ROLES } from "./access.js";
import { clearSession, fail, h, need, requireAuth, setSession } from "./http.js";
import { cloudUrl } from "./cloudinary.js";
import { FileDoc } from "./models.js";
import { runUnscoped } from "./context.js";
import { mailEnabled } from "./mail.js";
import { access, activity, auth, branches, settings, users } from "./services/admin.js";
import { cleanup, entries } from "./services/entries.js";
import { saveImage } from "./storage.js";
import { STATUSES, attendance, employees, todayStr } from "./services/staff.js";
import { purchases } from "./services/purchases.js";
import { cashbook } from "./services/cashbook.js";
import { customers, suppliers } from "./services/parties.js";
import { designs } from "./services/designs.js";
import { invoices, stock } from "./services/inventory.js";
import { dashboard, reports } from "./services/reports.js";

const phone = z.string().trim().regex(/^[0-9+\-\s]{7,15}$/, "Enter a valid phone number");
const optPhone = z.string().trim().regex(/^([0-9+\-\s]{7,15})?$/, "Enter a valid phone number").optional();
const str = (max = 500) => z.string().trim().max(max).optional();
const date = z.string().min(8, "Enter a date");
const num = z.number().finite();
const role = z.enum(ROLES);
const pwd = z.string().min(8, "Use at least 8 characters").max(200);

const S = {
  login: z.object({ login: z.string().trim().min(2, "Enter your email or username").max(120).optional(), email: z.string().trim().max(120).optional(), password: z.string().min(1).max(200) }),
  email: z.object({ email: z.string().email("Enter a valid email address") }),
  reset: z.object({ token: z.string().min(10), password: pwd }),
  change: z.object({ current: z.string().min(1), next: pwd }),
  customer: z.object({ name: z.string().trim().min(2, "Enter the customer's name").max(120), phone, altPhone: optPhone, city: str(80), address: str(300), business: str(200), notes: str(1000) }),
  supplier: z.object({ name: z.string().trim().min(2, "Enter the supplier's name").max(120), phone, category: z.string().min(1, "Choose a category"), address: str(300), notes: str(1000), photo: z.string().max(5_000_000).optional() }),
  supPay: z.object({ amount: num.positive("Enter a payment amount greater than zero"), date, note: str(200), ledgerId: z.string().optional(), method: z.enum(["Cash", "UPI", "Bank", "Cheque"]).optional() }),
  name: z.object({ name: z.string().trim().min(2, "Enter a name").max(80) }),
  design: z.object({ name: z.string().trim().min(2, "Enter a design name").max(120), description: str(1000), qty: z.number().int().positive("Enter the planned quantity"), photo: z.string().max(5_000_000).optional() }),
  photo: z.object({ photo: z.string().max(5_000_000) }),
  stage: z.object({ status: z.enum(["Pending", "In Progress", "On Hold"]), required: z.boolean(), supplierId: z.string().optional(), qty: num.optional(), rate: num.optional(), startDate: z.string().optional(), notes: str(500), photos: z.array(z.string().max(5_000_000)).max(3, "A stage can have up to 3 photos").optional(), materials: z.array(z.object({ itemId: z.string().min(1), qty: num.positive("Enter the quantity used") })).max(30).optional() }),
  final: z.object({ qty: z.number().int().positive("Enter the finished quantity") }),
  item: z.object({ name: z.string().trim().min(2, "Enter the item name").max(120), code: z.string().trim().regex(/^[A-Za-z0-9\-_.]{2,40}$/, "Use letters, numbers, - or _"), category: z.string().min(1, "Choose a category"), unit: z.string().min(1), min: num.min(0), purchaseRate: num.min(0), sellingRate: num.min(0), designNo: str(30), notes: str(500), photo: z.string().max(5_000_000).optional(), openingQty: num.min(0).optional() }),
  move: z.object({ kind: z.enum(["in", "out"]), qty: num.positive("Enter a quantity greater than zero"), note: str(300), override: z.object({ reason: z.string().trim().min(3, "Give a reason") }).optional() }),
  invoice: z.object({ customerId: z.string().min(1, "Choose a customer"), date, notes: str(500), items: z.array(z.object({ itemId: z.string().min(1), qty: num, rate: num, discount: num, taxId: z.string().optional() })).min(1, "Add at least one item") }),
  confirm: z.object({ override: z.object({ reason: z.string().trim().min(3, "Give a reason") }).optional() }),
  purchase: z.object({
    supplierId: z.string().min(1, "Choose a supplier"), date, notes: str(500),
    items: z.array(z.object({
      itemId: z.string().optional(),
      newItem: z.object({ name: z.string().trim().min(2, "Enter the item name").max(120), code: z.string().trim().regex(/^([A-Za-z0-9\-_.]{2,40})?$/, "Use letters, numbers, - or _").optional(), category: z.string().min(1, "Choose a category"), unit: z.string().min(1), sellingRate: num.min(0).optional(), notes: str(300) }).optional(),
      qty: num.positive("Enter the quantity"), rate: num.min(0, "Rate can't be negative"), photo: z.string().max(5_000_000).optional(),
    })).min(1, "Add at least one item").max(100),
    paid: z.object({ amount: num.min(0), method: z.enum(["Cash", "UPI", "Bank", "Cheque"]) }).optional(),
  }),
  cash: z.object({ type: z.enum(["in", "out"]), amount: num.positive("Enter an amount greater than zero"), date, mode: z.enum(["Cash", "UPI", "Bank", "Cheque"]), party: str(120), note: str(300) }),
  invPay: z.object({ amount: num.positive("Enter a payment amount greater than zero"), date, method: z.enum(["Cash", "UPI", "Bank", "Cheque"]), note: str(200) }),
  returns: z.object({ lines: z.array(z.object({ itemId: z.string(), qty: num.min(0) })), note: str(300) }),
  user: z.object({ name: z.string().trim().min(2, "Enter the user's name"), email: z.string().trim().email("Enter a valid email address").optional().or(z.literal("")), username: z.string().trim().max(30).optional(), role, password: pwd, branchId: z.string().optional() }),
  userEdit: z.object({ name: z.string().trim().min(2, "Enter the user's name"), role, active: z.boolean(), branchId: z.string().optional(), username: z.string().trim().max(30).optional() }),
  newPassword: z.object({ password: pwd }),
  branch: z.object({ name: z.string().trim().min(2, "Enter the branch name").max(80), code: z.string().trim().min(2, "Enter a short branch code").max(6), city: str(80), address: str(300), phone: optPhone }),
  employee: z.object({ name: z.string().trim().min(2, "Enter the employee's name").max(80), phone: optPhone, designation: str(80), joinDate: z.string().optional(), notes: str(500) }),
  empLogin: z.object({ username: z.string().trim().max(30).optional(), password: pwd, role: z.string().optional() }),
  attDay: z.object({ date: z.string().min(8), entries: z.array(z.object({ employeeId: z.string().min(1), status: z.enum(STATUSES).nullable(), inTime: z.string().optional(), outTime: z.string().optional(), note: str(200) })).min(1).max(500) }),
  rules: z.record(z.array(role)),
  settings: z.object({
    taxes: z.array(z.object({ id: z.string().min(1), name: z.string(), rate: num, inclusive: z.boolean() })).optional(),
    company: z.object({ name: z.string(), address: z.string(), phone: z.string() }).optional(),
    units: z.array(z.string().trim().min(1)).optional(), lowStockDefault: num.optional(), allowNegativeOverride: z.boolean().optional(),
    invoice: z.object({ prefix: z.string(), includeYear: z.boolean(), digits: num }).optional(),
  }),
};

const strict = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, keyGenerator: (req) => String(req.body?.login ?? req.body?.email ?? req.ip ?? "x").toLowerCase(), standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again in a few minutes." } });
export const api = Router();

// ---- public
api.post("/auth/login", strict, h(async (req, res) => {
  const b = S.login.parse(req.body);
  const id = b.login ?? b.email;
  if (!id) fail("Enter your email or username.");
  const u = await auth.login(id!, b.password);
  setSession(res, u.id);
  return u;
}));
api.get("/auth/options", h(async () => ({ emailReset: mailEnabled() })));
api.post("/auth/forgot-password", strict, h((req) => auth.forgotPassword(S.email.parse(req.body).email)));
api.post("/auth/reset-password", strict, h(async (req) => { const b = S.reset.parse(req.body); await auth.resetPassword(b.token, b.password); }));
api.post("/auth/logout", h(async (_req, res) => { clearSession(res); }));

// ---- everything below needs a signed-in user
api.use(requireAuth);
api.get("/auth/me", h(async (req) => req.user));
api.post("/auth/change-password", h(async (req) => { const b = S.change.parse(req.body); await auth.changePassword(req.user!, b.current, b.next); }));
api.get("/files/:name", h(async (req, res) => {
  if (!/^[A-Za-z0-9-]+\.(jpg|png|webp)$/.test(req.params.name)) fail("Not found.", 404);
  // An <img> tag cannot send the X-Branch-Id header, so the file is looked up across branches (its name is a random id)
  // and access is decided by branch: branch staff get their own branch's photos only, a Super Admin may open any.
  const f = await runUnscoped(async () => FileDoc.findById(req.params.name));
  if (!f || (req.user!.role !== "Super Admin" && f.branchId !== req.user!.branchId)) fail("Not found.", 404);
  if (f!.cloud) {
    const url = cloudUrl(f!.cloud, req.params.name.split(".").pop()!);
    if (!url) fail("Photo storage is not configured.", 500);
    res.set("Cache-Control", "private, max-age=86400");
    return void res.redirect(302, url!);
  }
  res.set({ "Content-Type": f!.contentType, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
  res.send(f!.data);
}));
api.delete("/designs/:id/stages/:sid", need("designs.delete"), h(async (req) => { await designs.removeStage(req.params.id, req.params.sid, req.user!); }));
api.delete("/designs/:id", need("designs.delete"), h(async (req) => { await designs.remove(req.params.id, req.user!); }));

api.get("/stock/:id/statement", h((req) => stock.statement(req.params.id, { from: req.query.from ? String(req.query.from) : undefined, to: req.query.to ? String(req.query.to) : undefined })));

api.get("/purchases", h(() => purchases.list()));
api.get("/purchases/:id", h((req) => purchases.get(req.params.id)));
api.post("/purchases", need("purchases.create"), h((req) => purchases.create(S.purchase.parse(req.body), req.user!)));
const purchaseEdit = z.object({ date, notes: str(500), items: z.array(z.object({ id: z.string(), qty: num.positive("Quantity must be above zero"), rate: num.min(0) })).min(1) });
api.put("/purchases/:id", need("purchases.create"), h(async (req) => { await purchases.update(req.params.id, purchaseEdit.parse(req.body), req.user!); }));
api.delete("/purchases/:id", need("billing.cancel"), h(async (req) => { await purchases.remove(req.params.id, req.user!); }));
api.post("/purchases/:id/payments", need("suppliers.pay"), h(async (req) => { await purchases.addPayment(req.params.id, S.invPay.parse(req.body), req.user!); }));
api.post("/purchases/:id/cancel", need("billing.cancel"), h(async (req) => { await purchases.cancel(req.params.id, req.user!); }));

api.get("/cashbook", need("cashbook.view"), h((req) => { const t = todayStr(); return cashbook.range(String(req.query.from ?? `${t.slice(0, 7)}-01`), String(req.query.to ?? t)); }));
api.post("/cashbook", need("cashbook.manage"), h((req) => cashbook.add(S.cash.parse(req.body), req.user!)));
api.put("/cashbook/:id", need("cashbook.manage"), h(async (req) => { await cashbook.update(req.params.id, S.cash.parse(req.body), req.user!); }));
api.delete("/cashbook/:id", need("cashbook.manage"), h(async (req) => { await cashbook.remove(req.params.id, req.user!); }));

api.get("/dashboard", h(() => dashboard.get()));

api.get("/customers", h(() => customers.list()));
api.post("/customers", h((req) => customers.create(S.customer.parse(req.body), req.user!)));
api.get("/customers/:id", h((req) => customers.get(req.params.id)));
api.put("/customers/:id", h((req) => customers.update(req.params.id, S.customer.parse(req.body), req.user!)));
api.delete("/customers/:id", need("customers.delete"), h((req) => customers.remove(req.params.id, req.user!)));

api.get("/suppliers", h(() => suppliers.list()));
api.post("/suppliers", h((req) => suppliers.create(S.supplier.parse(req.body), req.user!)));
api.get("/supplier-categories", h(() => suppliers.categories()));
api.post("/supplier-categories", need("suppliers.categories"), h((req) => suppliers.addCategory(S.name.parse(req.body).name, req.user!)));
api.get("/suppliers/:id", h((req) => suppliers.get(req.params.id)));
api.put("/suppliers/:id", h((req) => suppliers.update(req.params.id, S.supplier.parse(req.body), req.user!)));
api.post("/suppliers/:id/payments", need("suppliers.pay"), h((req) => suppliers.addPayment(req.params.id, S.supPay.parse(req.body), req.user!)));

const entry = z.object({ amount: num.positive("Enter an amount greater than zero"), date, note: str(200), method: z.enum(["Cash", "UPI", "Bank", "Cheque"]).optional(), cash: z.boolean().optional() });
api.post("/suppliers/:id/got", need("suppliers.pay"), h(async (req) => { await entries.addGot(req.params.id, entry.parse(req.body), req.user!); }));
api.put("/supplier-entries/:id", need("suppliers.pay"), h(async (req) => { await entries.editGot(req.params.id, entry.parse(req.body), req.user!); }));
api.delete("/supplier-entries/:id", need("suppliers.pay"), h(async (req) => { await entries.removeGot(req.params.id, req.user!); }));
api.put("/supplier-payments/:id", need("suppliers.pay"), h(async (req) => { await entries.editPayment(req.params.id, entry.parse(req.body), req.user!); }));
api.delete("/supplier-payments/:id", need("suppliers.pay"), h(async (req) => { await entries.removePayment(req.params.id, req.user!); }));
api.post("/cleanup", need("settings.manage"), h((req) => cleanup(z.object({ what: z.enum(["cashbook", "supplier", "attendance", "activity"]), from: date, to: date, dryRun: z.boolean() }).parse(req.body), req.user!)));
/** Photos are sent as soon as they are picked, so pressing Save later only sends a short link. */
api.post("/uploads", h(async (req) => ({ url: await saveImage(S.photo.parse(req.body).photo) })));

api.get("/designs", h(() => designs.list()));
api.post("/designs", need("designs.edit"), h((req) => designs.create(S.design.parse(req.body), req.user!)));
api.get("/designs/:id", h((req) => designs.get(req.params.id)));
api.put("/designs/:id", need("designs.edit"), h((req) => designs.update(req.params.id, S.design.parse(req.body), req.user!)));
api.post("/designs/:id/photos", need("designs.edit"), h((req) => designs.addPhoto(req.params.id, S.photo.parse(req.body).photo, req.user!)));
api.post("/designs/:id/stages", need("designs.edit"), h((req) => designs.addCustomStage(req.params.id, S.name.parse(req.body).name, req.user!)));
api.put("/designs/:id/stages/:sid", need("designs.edit"), h((req) => designs.saveStage(req.params.id, req.params.sid, S.stage.parse(req.body), req.user!)));
api.post("/designs/:id/stages/:sid/confirm", need("designs.edit"), h((req) => designs.confirmStage(req.params.id, req.params.sid, req.user!)));
api.post("/designs/:id/stages/:sid/cancel-work", need("designs.edit"), h((req) => designs.cancelWork(req.params.id, req.params.sid, req.user!)));
api.post("/designs/:id/final-stock", need("designs.finalize"), h((req) => designs.finalize(req.params.id, S.final.parse(req.body).qty, req.user!)));

api.get("/stock", h(() => stock.list()));
api.post("/stock", need("stock.manage"), h((req) => stock.create(S.item.parse(req.body), req.user!)));
api.get("/stock-categories", h(() => stock.categories()));
api.post("/stock-categories", need("stock.manage"), h((req) => stock.addCategory(S.name.parse(req.body).name, req.user!)));
api.get("/stock-movements", h((req) => stock.movements(req.query.all === "1")));
api.put("/stock/:id", need("stock.manage"), h((req) => stock.update(req.params.id, S.item.omit({ openingQty: true }).parse(req.body), req.user!)));
api.post("/stock/:id/move", need("stock.manage"), h((req) => stock.move(req.params.id, S.move.parse(req.body), req.user!)));

api.get("/invoices", h(() => invoices.list()));
api.post("/invoices", need("billing.create"), h((req) => invoices.create(S.invoice.parse(req.body), req.user!)));
api.get("/invoices/:id", h((req) => invoices.get(req.params.id)));
api.put("/invoices/:id", need("billing.create"), h((req) => invoices.update(req.params.id, S.invoice.parse(req.body), req.user!)));
api.delete("/invoices/:id", need("billing.cancel"), h(async (req) => { await invoices.remove(req.params.id, req.user!); }));
api.post("/invoices/:id/confirm", need("billing.confirm"), h((req) => invoices.confirm(req.params.id, S.confirm.parse(req.body ?? {}).override, req.user!)));
api.post("/invoices/:id/cancel", need("billing.cancel"), h((req) => invoices.cancel(req.params.id, req.user!)));
api.post("/invoices/:id/payments", need("billing.payment"), h((req) => invoices.addPayment(req.params.id, S.invPay.parse(req.body), req.user!)));
api.post("/invoices/:id/returns", need("billing.return"), h((req) => invoices.returnItems(req.params.id, S.returns.parse(req.body), req.user!)));

api.get("/settings", h(() => settings.get()));
api.put("/settings", need("settings.manage"), h((req) => settings.save(S.settings.parse(req.body), req.user!)));
api.get("/access", h(() => access.get()));
api.put("/access", need("users.manage"), h((req) => access.save(S.rules.parse(req.body), req.user!)));
api.get("/users", need("users.manage"), h(() => users.list()));
api.post("/users", need("users.manage"), h((req) => users.create(S.user.parse(req.body), req.user!)));
api.put("/users/:id", need("users.manage"), h((req) => users.update(req.params.id, S.userEdit.parse(req.body), req.user!)));
api.put("/users/:id/password", need("users.manage"), h(async (req) => { await users.setPassword(req.params.id, S.newPassword.parse(req.body).password, req.user!); }));

api.get("/branches", h((req) => branches.list(req.user!)));
api.post("/branches", need("branches.manage"), h((req) => branches.create(S.branch.parse(req.body), req.user!)));
api.put("/branches/:id", need("branches.manage"), h((req) => branches.update(req.params.id, S.branch.extend({ active: z.boolean() }).parse(req.body), req.user!)));

api.get("/employees", need("employees.view"), h(() => employees.list()));
api.post("/employees", need("employees.manage"), h((req) => employees.create(S.employee.extend({ login: z.object({ username: z.string().trim().min(3, "Username needs at least 3 characters").max(30), password: pwd, role: z.string().optional() }).optional() }).parse(req.body), req.user!)));
api.put("/employees/:id", need("employees.manage"), h((req) => employees.update(req.params.id, S.employee.extend({ active: z.boolean() }).parse(req.body), req.user!)));
api.put("/employees/:id/login", need("employees.manage"), h((req) => employees.setLogin(req.params.id, S.empLogin.parse(req.body), req.user!)));

api.get("/attendance/month", need("attendance.view"), h((req) => attendance.month(String(req.query.month ?? todayStr().slice(0, 7)))));
api.get("/attendance/me", need("attendance.self"), h((req) => attendance.me(String(req.query.month ?? todayStr().slice(0, 7)), req.user!)));
api.post("/attendance/check-in", need("attendance.self"), h((req) => attendance.checkIn(req.user!)));
api.post("/attendance/check-out", need("attendance.self"), h((req) => attendance.checkOut(req.user!)));
api.get("/attendance", need("attendance.view"), h((req) => attendance.day(String(req.query.date ?? todayStr()))));
api.put("/attendance", need("attendance.mark"), h(async (req) => { const b = S.attDay.parse(req.body); await attendance.saveDay(b.date, b.entries, req.user!); }));

api.get("/activity", need("users.manage"), h(() => activity.list()));
api.get("/reports/data", need("reports.view"), h(() => reports.data()));
