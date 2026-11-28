// Creates the first Super Admin and the starting configuration. Safe to run more than once. No fake business data.
import bcrypt from "bcryptjs";
import { config } from "./config.js";
import { connectDb } from "./db.js";
import { Category, Counter, Setting, User } from "./models.js";
import { DEFAULT_RULES } from "./access.js";
import { DEFAULT_SETTINGS, STOCK_CATEGORIES, SUPPLIER_CATEGORIES } from "./defaults.js";

export async function seed(email?: string, pw?: string, adminName = config.SEED_ADMIN_NAME) {
  if (!email || !pw) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in apps/api/.env first.");
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new Error("SEED_ADMIN_PASSWORD needs 8+ characters with a letter and a number.");
  if (!(await User.exists({ email: email.toLowerCase() }))) {
    await User.create({ name: adminName, email: email.toLowerCase(), passwordHash: await bcrypt.hash(pw, 10), role: "Super Admin", active: true, createdAt: new Date() });
    console.log(`Created Super Admin ${email}`);
  } else console.log("Super Admin already exists, left unchanged.");
  if (!(await Setting.exists({ _id: "main" }))) await Setting.create({ _id: "main", data: DEFAULT_SETTINGS });
  if (!(await Setting.exists({ _id: "access" }))) await Setting.create({ _id: "access", data: DEFAULT_RULES });
  if (!(await Counter.exists({ _id: "design" }))) await Counter.create({ _id: "design", seq: 1000 }); // first design is D-1001
  for (const [kind, names] of [["supplier", SUPPLIER_CATEGORIES], ["stock", STOCK_CATEGORIES]] as const) {
    for (const name of names) await Category.updateOne({ kind, key: name.toLowerCase() }, { $setOnInsert: { kind, name, key: name.toLowerCase() } }, { upsert: true });
  }
  console.log("Seed complete.");
}
// Runs only when started as `npm run seed`, not when imported by the tests.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("/seed.ts")) {
  connectDb().then(() => seed(config.SEED_ADMIN_EMAIL, config.SEED_ADMIN_PASSWORD)).then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
}
