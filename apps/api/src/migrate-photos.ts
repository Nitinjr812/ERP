// One-off: earlier local versions saved photos as files in apps/api/uploads. This copies them into the database
// (collection "files") so the same /api/files/<name> links keep working. Safe to run more than once.
//   npm run migrate-photos            (or: npm run migrate-photos -- path/to/uploads)
import fs from "node:fs";
import path from "node:path";
import { runUnscoped } from "./context.js";
import { connectDb } from "./db.js";
import { Branch, FileDoc } from "./models.js";

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
async function main() {
  const dir = path.resolve(process.argv[2] ?? "uploads");
  if (!fs.existsSync(dir)) throw new Error(`Folder not found: ${dir}`);
  await connectDb();
  const branch = await Branch.findOne().sort({ createdAt: 1 });
  if (!branch) throw new Error("Run npm run seed first, it creates the first branch.");
  let done = 0, skipped = 0;
  for (const f of fs.readdirSync(dir)) {
    const type = TYPES[path.extname(f).toLowerCase()];
    if (!type || !/^[A-Za-z0-9-]+\.(jpg|png|webp)$/.test(f)) { skipped++; continue; }
    if (await FileDoc.exists({ _id: f })) { skipped++; continue; }
    const data = fs.readFileSync(path.join(dir, f));
    await FileDoc.create({ _id: f, contentType: type, size: data.length, data, createdAt: new Date(), branchId: String(branch._id) });
    done++;
  }
  console.log(`Copied ${done} photos into the database, skipped ${skipped}.`);
}
runUnscoped(main).then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
