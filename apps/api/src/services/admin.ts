import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { Activity, Setting, User } from "../models.js";
import { DEFAULT_RULES, ROLES, getRules, setRulesCache, type Role } from "../access.js";
import { DEFAULT_SETTINGS } from "../defaults.js";
import { fail, type Actor } from "../http.js";

export const act = (who: Actor | string, text: string) => Activity.create({ user: typeof who === "string" ? who : who.name, text, at: new Date() });
const session = (u: any) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role });
const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
function checkPassword(p: string) {
  if (typeof p !== "string" || p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) fail("Use at least 8 characters with a letter and a number.");
}

export const auth = {
  async login(email: string, password: string) {
    const u = await User.findOne({ email: String(email).trim().toLowerCase() });
    // Same message for unknown email and wrong password, so accounts can't be probed.
    if (!u || !(await bcrypt.compare(String(password), u.passwordHash))) fail("Email or password is incorrect.", 401);
    if (!u.active) fail("This account is deactivated. Ask an administrator.", 403);
    return session(u);
  },
  async forgotPassword(email: string) {
    const u = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (u && u.active) {
      const token = crypto.randomBytes(32).toString("hex");
      u.resetHash = hashToken(token); u.resetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await u.save();
      // No email service yet: the link is printed in this server's console (development).
      console.log(`[password reset] ${u.email}: http://localhost:5173/reset-password?token=${token}`);
    }
  },
  async resetPassword(token: string, next: string) {
    checkPassword(next);
    const u = await User.findOne({ resetHash: hashToken(String(token)), resetExpires: { $gt: new Date() } });
    if (!u) fail("This reset link is invalid or has expired.");
    u.passwordHash = await bcrypt.hash(next, 10); u.resetHash = undefined; u.resetExpires = undefined;
    await u.save(); await act(u.name, "Reset their password");
  },
  async changePassword(actor: Actor, current: string, next: string) {
    const u = await User.findById(actor.id);
    if (!u || !(await bcrypt.compare(String(current), u.passwordHash))) fail("Your current password is incorrect.");
    checkPassword(next);
    u.passwordHash = await bcrypt.hash(next, 10); await u.save(); await act(actor, "Changed their password");
  },
};

export const users = {
  async list() {
    return (await User.find().sort({ createdAt: 1 })).map((u) => ({ ...session(u), active: u.active, createdAt: u.createdAt }));
  },
  async create(v: { name: string; email: string; role: Role; password: string }, actor: Actor) {
    if (!ROLES.includes(v.role)) fail("Choose a valid role.");
    checkPassword(v.password);
    if (await User.exists({ email: v.email.trim().toLowerCase() })) fail("A user with that email already exists.", 409);
    await User.create({ name: v.name.trim(), email: v.email.trim().toLowerCase(), role: v.role, passwordHash: await bcrypt.hash(v.password, 10), active: true, createdAt: new Date() });
    await act(actor, `Added user ${v.name}`);
  },
  async update(id: string, v: { name: string; role: Role; active: boolean }, actor: Actor) {
    const u = await User.findById(id);
    if (!u) fail("User not found.", 404);
    if (!ROLES.includes(v.role)) fail("Choose a valid role.");
    if (id === actor.id && !v.active) fail("You can't deactivate your own account.");
    const otherAdmins = await User.countDocuments({ role: "Super Admin", active: true, _id: { $ne: id } });
    if (u.role === "Super Admin" && (v.role !== "Super Admin" || !v.active) && otherAdmins === 0) fail("There must be at least one active Super Admin.");
    u.name = v.name.trim(); u.role = v.role; u.active = v.active;
    await u.save(); await act(actor, `Updated user ${u.name}`);
  },
};

export const access = {
  get: () => getRules(),
  async save(rules: Record<string, Role[]>, actor: Actor) {
    const next: Record<string, Role[]> = {};
    for (const k of Object.keys(DEFAULT_RULES)) {
      const r = (rules[k] ?? []).filter((x) => ROLES.includes(x));
      next[k] = k === "users.manage" ? ["Super Admin"] : [...new Set<Role>(["Super Admin", ...r])]; // locked so nobody can lock themselves out
    }
    await Setting.findByIdAndUpdate("access", { data: next }, { upsert: true });
    setRulesCache(next); await act(actor, "Updated role permissions");
    return next;
  },
};

export async function getSettings() {
  return ((await Setting.findById("main"))?.data as typeof DEFAULT_SETTINGS) ?? structuredClone(DEFAULT_SETTINGS);
}
export const settings = {
  get: getSettings,
  async save(v: any, actor: Actor) {
    const cur: any = await getSettings();
    if (v.taxes) {
      if (v.taxes.some((t: any) => String(t.name).trim().length < 2)) fail("Every tax needs a name.");
      if (v.taxes.some((t: any) => !(t.rate >= 0 && t.rate <= 100))) fail("Tax rates must be between 0 and 100.");
    }
    if (v.units && (!v.units.length || new Set(v.units.map((u: string) => u.toLowerCase())).size !== v.units.length)) fail("Units must be unique and not empty.");
    if (v.lowStockDefault !== undefined && !(v.lowStockDefault >= 0)) fail("Low-stock level can't be negative.");
    if (v.invoice && (!/^[A-Za-z0-9]{1,8}$/.test(v.invoice.prefix) || !(v.invoice.digits >= 3 && v.invoice.digits <= 8))) fail("Use a prefix of 1 to 8 letters or numbers and 3 to 8 digits.");
    if (v.company && String(v.company.name).trim().length < 2) fail("Enter the company name.");
    const next = { ...cur, ...v, company: { ...cur.company, ...(v.company ?? {}) }, invoice: { ...cur.invoice, ...(v.invoice ?? {}) } };
    await Setting.findByIdAndUpdate("main", { data: next }, { upsert: true });
    await act(actor, "Updated settings");
    return next;
  },
};

export const activity = {
  async list() { return (await Activity.find().sort({ at: -1 }).limit(500)).map((a) => a.toJSON()); },
};
