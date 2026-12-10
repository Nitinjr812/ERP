import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { Activity, Branch, Employee, Setting, User } from "../models.js";
import { runInBranch } from "../context.js";
import { mailEnabled, sendResetMail } from "../mail.js";
import { DEFAULT_RULES, ROLES, getRules, setRulesCache, type Role } from "../access.js";
import { DEFAULT_SETTINGS } from "../defaults.js";
import { fail, type Actor } from "../http.js";

export const act = (who: Actor | string, text: string) => Activity.create({ user: typeof who === "string" ? who : who.name, text, at: new Date() });
const session = (u: any) => ({ id: String(u._id), name: u.name, email: u.email, username: u.username, role: u.role, branchId: u.branchId });
const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
export function checkPassword(p: string) {
  if (typeof p !== "string" || p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) fail("Use at least 8 characters with a letter and a number.");
}

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const normName = (v: string) => String(v).trim().toLowerCase();
export function checkUsername(u: string) { if (!USERNAME.test(u)) fail("Username needs 3 to 30 characters: letters, numbers, dot, dash or underscore."); }
async function branchOrFail(id?: string) {
  if (!id) fail("Choose a branch for this user.");
  const b = await Branch.findById(id).catch(() => null);
  if (!b) fail("That branch does not exist.");
  return b;
}

export const auth = {
  /** Sign in with an email or a username (factory staff usually have a username, not an email). */
  async login(loginId: string, password: string) {
    const key = normName(loginId);
    const u = await User.findOne({ $or: [{ email: key }, { username: key }] });
    // Same message for unknown ID and wrong password, so accounts can't be probed.
    if (!u || !(await bcrypt.compare(String(password), u.passwordHash))) fail("Login ID or password is incorrect.", 401);
    if (!u.active) fail("This account is deactivated. Ask an administrator.", 403);
    if (u.role !== "Super Admin") {
      const b = u.branchId ? await Branch.findById(u.branchId).catch(() => null) : null;
      if (!b) fail("Your account is not assigned to a branch. Ask the administrator.", 403);
      if (!b!.active) fail("Your branch is switched off. Ask the administrator.", 403);
    }
    return session(u);
  },
  /** Emails a reset link. When email is not set up nothing is created and the caller is told so (the screen then says to ask an admin). */
  async forgotPassword(email: string) {
    if (!mailEnabled()) return { emailEnabled: false };
    const u = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (u && u.active && u.email) {
      const token = crypto.randomBytes(32).toString("hex");
      u.resetHash = hashToken(token); u.resetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await u.save();
      try { await sendResetMail(u.email, token); } catch (e: any) { console.error("Could not send the reset email:", e.message); }
    }
    return { emailEnabled: true }; // same answer whether or not the account exists
  },
  async resetPassword(token: string, next: string) {
    checkPassword(next);
    const u = await User.findOne({ resetHash: hashToken(String(token)), resetExpires: { $gt: new Date() } });
    if (!u) fail("This reset link is invalid or has expired.");
    u.passwordHash = await bcrypt.hash(next, 10); u.resetHash = undefined; u.resetExpires = undefined;
    await u.save();
    if (u.branchId) await runInBranch(String(u.branchId), () => act(u.name, "Reset their password")); // this route has no signed-in branch, so log it in the user's own branch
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
    const names = new Map((await Branch.find()).map((b: any) => [String(b._id), b.name]));
    return (await User.find().sort({ createdAt: 1 })).map((u) => ({ ...session(u), active: u.active, createdAt: u.createdAt, branchName: u.branchId ? names.get(u.branchId) : undefined }));
  },
  async create(v: { name: string; email?: string; username?: string; role: Role; password: string; branchId?: string }, actor: Actor) {
    if (!ROLES.includes(v.role)) fail("Choose a valid role.");
    const email = v.email?.trim().toLowerCase() || undefined, username = v.username?.trim() ? normName(v.username) : undefined;
    if (!email && !username) fail("Give the user an email or a username to sign in with.");
    if (username) checkUsername(username);
    checkPassword(v.password);
    if (email && (await User.exists({ email }))) fail("A user with that email already exists.", 409);
    if (username && (await User.exists({ username }))) fail("That username is already taken.", 409);
    const branchId = v.role === "Super Admin" ? undefined : String((await branchOrFail(v.branchId))._id); // Super Admins work across all branches
    await User.create({ name: v.name.trim(), email, username, role: v.role, branchId, passwordHash: await bcrypt.hash(v.password, 10), active: true, createdAt: new Date() });
    await act(actor, `Added user ${v.name}`);
  },
  async update(id: string, v: { name: string; role: Role; active: boolean; branchId?: string; username?: string }, actor: Actor) {
    const u = await User.findById(id);
    if (!u) fail("User not found.", 404);
    if (!ROLES.includes(v.role)) fail("Choose a valid role.");
    if (id === actor.id && !v.active) fail("You can't deactivate your own account.");
    const otherAdmins = await User.countDocuments({ role: "Super Admin", active: true, _id: { $ne: id } });
    if (u.role === "Super Admin" && (v.role !== "Super Admin" || !v.active) && otherAdmins === 0) fail("There must be at least one active Super Admin.");
    const branchId = v.role === "Super Admin" ? undefined : String((await branchOrFail(v.branchId ?? u.branchId))._id);
    const linked: any = await Employee.collection.findOne({ userId: id }); // raw read: employees are branch-scoped, this check must see all
    if (linked && branchId && String(linked.branchId) !== branchId) fail("This user is linked to an employee record in another branch. Edit that employee instead.");
    if (v.username !== undefined) {
      const username = v.username.trim() ? normName(v.username) : undefined;
      if (username) { checkUsername(username); if (await User.exists({ username, _id: { $ne: id } })) fail("That username is already taken.", 409); }
      else if (!u.email) fail("A user needs an email or a username to sign in.");
      u.username = username;
    }
    u.name = v.name.trim(); u.role = v.role; u.active = v.active; u.branchId = branchId;
    await u.save(); await act(actor, `Updated user ${u.name}`);
  },
  /** Admin sets a new password (there is no email service yet, so this is how a forgotten password is fixed). */
  async setPassword(id: string, password: string, actor: Actor) {
    const u = await User.findById(id);
    if (!u) fail("User not found.", 404);
    checkPassword(password);
    u.passwordHash = await bcrypt.hash(password, 10); u.resetHash = undefined; u.resetExpires = undefined;
    await u.save(); await act(actor, `Set a new password for ${u.name}`);
  },
};

export const branches = {
  async list(actor: Actor) {
    const rows = actor.role === "Super Admin" ? await Branch.find().sort({ createdAt: 1 }) : await Branch.find({ _id: actor.branchId });
    return rows.map((b: any) => b.toJSON());
  },
  async create(v: { name: string; code: string; city?: string; address?: string; phone?: string }, actor: Actor) {
    const name = v.name.trim(), code = v.code.trim().toUpperCase();
    if (name.length < 2) fail("Enter the branch name.");
    if (!/^[A-Z0-9]{2,6}$/.test(code)) fail("Branch code needs 2 to 6 letters or numbers.");
    if (await Branch.exists({ nameKey: name.toLowerCase() })) fail("A branch with that name already exists.", 409);
    if (await Branch.exists({ code })) fail("That branch code is already used.", 409);
    const b = await Branch.create({ name, nameKey: name.toLowerCase(), code, city: v.city?.trim() || undefined, address: v.address?.trim() || undefined, phone: v.phone?.trim() || undefined, active: true, createdAt: new Date() });
    await act(actor, `Created branch ${name}`);
    return b.toJSON();
  },
  async update(id: string, v: { name: string; code: string; city?: string; address?: string; phone?: string; active: boolean }, actor: Actor) {
    const b = await Branch.findById(id);
    if (!b) fail("Branch not found.", 404);
    const name = v.name.trim(), code = v.code.trim().toUpperCase();
    if (name.length < 2) fail("Enter the branch name.");
    if (!/^[A-Z0-9]{2,6}$/.test(code)) fail("Branch code needs 2 to 6 letters or numbers.");
    if (await Branch.exists({ nameKey: name.toLowerCase(), _id: { $ne: id } })) fail("A branch with that name already exists.", 409);
    if (await Branch.exists({ code, _id: { $ne: id } })) fail("That branch code is already used.", 409);
    if (!v.active && b.active && (await Branch.countDocuments({ active: true, _id: { $ne: id } })) === 0) fail("At least one branch must stay active.");
    Object.assign(b, { name, nameKey: name.toLowerCase(), code, city: v.city?.trim() || undefined, address: v.address?.trim() || undefined, phone: v.phone?.trim() || undefined, active: v.active });
    await b.save(); await act(actor, `Updated branch ${name}`);
    return b.toJSON();
  },
};

export const access = {
  get: () => getRules(),
  async save(rules: Record<string, Role[]>, actor: Actor) {
    const next: Record<string, Role[]> = {};
    for (const k of Object.keys(DEFAULT_RULES)) {
      const r = (rules[k] ?? []).filter((x) => ROLES.includes(x));
      next[k] = k === "users.manage" || k === "branches.manage" ? ["Super Admin"] : [...new Set<Role>(["Super Admin", ...r])]; // locked so nobody can lock themselves out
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
