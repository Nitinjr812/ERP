// Backup and restore without mongodump: every collection (photos included, they live in the "files" collection)
// as one EJSON line per document, which keeps dates, ids and binary data exact, plus a manifest with counts so a restore can be checked.
//   npm run backup                              -> apps/api/backups/erp-YYYY-MM-DD_HH-MM-SS/
//   npm run restore -- backups/<folder>         -> only into an empty database
//   npm run restore -- backups/<folder> --replace --yes   -> wipes the current data first
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import mongoose from "mongoose";
import { connectDb } from "./db.js";
import "./models.js"; // registers every model so indexes can be rebuilt after a restore

const { EJSON } = mongoose.mongo.BSON;
const db = () => mongoose.connection.db!;
export const backupRoot = path.resolve(process.env.BACKUP_DIR ?? "backups");

async function userCollections() {
  return (await db().listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith("system.")).sort();
}

export async function backupTo(dir: string) {
  fs.mkdirSync(path.join(dir, "data"), { recursive: true });
  const counts: Record<string, number> = {};
  for (const name of await userCollections()) {
    const out = fs.openSync(path.join(dir, "data", `${name}.ejson`), "w");
    let n = 0;
    for await (const doc of db().collection(name).find()) { fs.writeSync(out, EJSON.stringify(doc, { relaxed: false }) + "\n"); n++; }
    fs.closeSync(out); counts[name] = n;
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ app: "erp", createdAt: new Date().toISOString(), database: db().databaseName, counts }, null, 2));
  return { counts };
}

/** Reads one collection file line by line, so a large photo collection never has to fit in memory at once. */
async function insertFile(name: string, file: string) {
  const col = db().collection(name);
  let batch: any[] = [], bytes = 0;
  const flush = async () => { if (batch.length) { await col.insertMany(batch); batch = []; bytes = 0; } };
  for await (const line of readline.createInterface({ input: fs.createReadStream(file, "utf8"), crlfDelay: Infinity })) {
    if (!line) continue;
    batch.push(EJSON.parse(line, { relaxed: false })); bytes += line.length;
    if (batch.length >= 200 || bytes > 8_000_000) await flush();
  }
  await flush();
}

export async function restoreFrom(dir: string, o: { replace?: boolean } = {}) {
  const manifestPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error(`"${dir}" is not a backup folder (manifest.json is missing).`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const existing = await userCollections();
  let have = 0;
  for (const n of existing) have += await db().collection(n).estimatedDocumentCount();
  if (have > 0 && !o.replace) throw new Error("The database already has data. Restoring would mix old and new records. Use --replace --yes to wipe it first.");
  if (o.replace) for (const n of existing) await db().collection(n).drop();
  for (const name of Object.keys(manifest.counts)) {
    await db().createCollection(name).catch(() => {});
    await insertFile(name, path.join(dir, "data", `${name}.ejson`));
    const got = await db().collection(name).countDocuments();
    if (got !== manifest.counts[name]) throw new Error(`Restore check failed for "${name}": expected ${manifest.counts[name]} records, found ${got}.`);
  }
  for (const m of Object.values(mongoose.models)) await m.syncIndexes(); // the unique indexes are what prevent duplicates, so rebuild them
  return manifest;
}

async function cli() {
  const [cmd, folder, ...flags] = process.argv.slice(2);
  await connectDb();
  if (cmd === "backup") {
    const stamp = new Date().toISOString().replace("T", "_").replace(/:/g, "-").slice(0, 19);
    const dir = path.join(backupRoot, `erp-${stamp}`);
    const r = await backupTo(dir);
    console.log(`Backup saved to ${dir}\n${Object.entries(r.counts).map(([k, v]) => `  ${k}: ${v}`).join("\n")}\n(photos are the "files" records)`);
  } else if (cmd === "restore") {
    if (!folder) throw new Error("Say which backup: npm run restore -- backups/<folder>");
    const replace = flags.includes("--replace");
    if (replace && !flags.includes("--yes")) throw new Error(`--replace will ERASE the current data in "${mongoose.connection.name}". Add --yes if you are sure: npm run restore -- ${folder} --replace --yes`);
    const m = await restoreFrom(path.resolve(folder), { replace });
    console.log(`Restored backup from ${m.createdAt}: ${Object.values<number>(m.counts).reduce((a, b) => a + b, 0)} records. Indexes rebuilt.`);
  } else throw new Error("Use: npm run backup | npm run restore -- <folder> [--replace --yes]");
}
if (process.argv[1]?.replace(/\\/g, "/").endsWith("/backup.ts")) cli().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
