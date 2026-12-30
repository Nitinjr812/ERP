import crypto from "node:crypto";
import { Design, Ledger, StockItem, nextSeq } from "../models.js";
import { sum } from "../calc.js";
import { tx } from "../db.js";
import { r2 } from "../calc.js";
import { fail, type Actor } from "../http.js";
import { DESIGN_STAGES } from "../defaults.js";
import { saveImage } from "../storage.js";
import { applyMovement } from "./stockcore.js";
import { act } from "./admin.js";

const uid = () => crypto.randomUUID();
const newStages = () => DESIGN_STAGES.map((name, i) => ({ id: uid(), name, order: i, custom: false, required: !(name === "Manual Work" || name === "Custom Work"), final: name === "Stock", status: "Pending", updatedBy: "System", updatedAt: new Date() }));
const isReady = (d: any) => d.status === "in_process" && d.stages.filter((s: any) => s.required && !s.final).every((s: any) => s.status === "Completed");

async function load(id: string, session?: any) {
  const d = await Design.findById(id).session(session ?? null);
  if (!d) fail("Design not found.", 404);
  return d!;
}
const log = (d: any, actor: Actor, text: string) => {
  d.history.unshift({ id: uid(), at: new Date(), by: actor.name, text });
  return act(actor, `${d.no}: ${text}`);
};
/**
 * Stock a stage uses up (grey fabric, lace ...). Saving the stage takes the difference from stock, or gives it back.
 * Every change has its own revision number, so repeating a request can never take stock twice.
 */
async function syncMaterials(d: any, s: any, wanted: { itemId: string; qty: number }[], actor: Actor, session: any) {
  const want = new Map<string, number>();
  for (const m of wanted) want.set(m.itemId, r2((want.get(m.itemId) ?? 0) + m.qty));
  const have = new Map<string, number>((s.materials ?? []).map((m: any) => [m.itemId, m.qty]));
  const ids = [...new Set([...want.keys(), ...have.keys()])];
  const items = new Map((await StockItem.find({ _id: { $in: ids } }).session(session)).map((i: any) => [String(i._id), i]));
  const rev = (s.matRev ?? 0) + 1;
  let changed = false;
  for (const id of ids) {
    const delta = r2((want.get(id) ?? 0) - (have.get(id) ?? 0));
    if (!delta) continue;
    if (!items.get(id)) fail("A stock item you chose no longer exists.", 404);
    changed = true;
    await applyMovement(session, id, delta > 0 ? "consume" : "consume_return", -delta, "stage", `${s.id}#${rev}`, { note: `${d.no} – ${s.name}`, by: actor.name });
  }
  if (changed) {
    s.matRev = rev;
    s.materials = [...want].map(([itemId, qty]) => ({ itemId, qty, name: items.get(itemId)!.name, unit: items.get(itemId)!.unit }));
  }
  return changed;
}
const editable = (d: any) => { if (d.status === "achieved") fail("Achieved designs can't be edited."); };

/** One ledger entry per stage (unique index on stageId). Saving again updates it, clearing it reverses it. */
async function syncLedger(d: any, s: any, session: any) {
  const e = await Ledger.findOne({ stageId: s.id }).session(session);
  if (s.supplierId && s.qty && s.rate) {
    const amount = r2(s.qty * s.rate);
    s.amount = amount;
    if (e) { e.set({ supplierId: s.supplierId, qty: s.qty, rate: s.rate, amount, status: "active", notes: s.notes }); await e.save({ session }); }
    else await Ledger.create([{ supplierId: s.supplierId, designId: String(d._id), designNo: d.no, stageId: s.id, stage: s.name, date: new Date(), qty: s.qty, rate: s.rate, amount, status: "active", notes: s.notes }], { session });
  } else {
    s.amount = undefined;
    if (e && e.status === "active") { e.status = "cancelled"; await e.save({ session }); }
  }
}

export const designs = {
  async list() { return (await Design.find().select("-history").sort({ createdAt: -1 })).map((d) => d.toJSON()); },
  async get(id: string) { return (await load(id)).toJSON(); },
  async create(v: any, actor: Actor) {
    const photo = await saveImage(v.photo);
    const no = `D-${1000 + (await nextSeq("design"))}`; // each branch starts at D-1001
    const d = await Design.create({ no, name: v.name.trim(), description: v.description || undefined, photos: photo ? [photo] : [], status: "in_process", qty: v.qty, stages: newStages(), history: [], createdAt: new Date(), createdBy: actor.name });
    await log(d, actor, "Design created"); await d.save();
    return d.toJSON();
  },
  async update(id: string, v: any, actor: Actor) {
    const d = await load(id); editable(d);
    d.set({ name: v.name.trim(), description: v.description || undefined, qty: v.qty });
    await log(d, actor, "Updated design details"); await d.save();
  },
  async addPhoto(id: string, photo: string, actor: Actor) {
    const d = await load(id);
    if (d.photos.length >= 6) fail("A design can have up to 6 photos.");
    d.photos.push((await saveImage(photo))!); await log(d, actor, "Added a photo"); await d.save();
  },
  async saveStage(id: string, stageId: string, v: any, actor: Actor) {
    if (v.photos && v.photos.length > 3) fail("A stage can have up to 3 photos.");
    const photos = v.photos ? ((await Promise.all(v.photos.map((p: string) => saveImage(p)))).filter(Boolean) as string[]) : undefined; // saved before the transaction
    return tx(async (session) => {
      const d = await load(id, session); editable(d);
      const s = d.stages.find((x: any) => x.id === stageId);
      if (!s) fail("Stage not found.", 404);
      if (s.final) fail("The Stock stage is completed through final stock entry.");
      if (v.supplierId && !(v.qty && v.qty > 0)) fail("Enter the work quantity for this supplier.");
      if (v.rate !== undefined && v.rate < 0) fail("Rate can't be negative.");
      const status = s.status === "Completed" ? "Completed" : v.status; // completion needs explicit confirmation
      s.set({ required: v.required, status, supplierId: v.supplierId || undefined, qty: v.qty, rate: v.rate, startDate: v.startDate ? new Date(v.startDate) : status === "In Progress" ? new Date() : undefined, notes: v.notes, updatedBy: actor.name, updatedAt: new Date() });
      if (photos) s.photos = photos;
      if (v.materials) await syncMaterials(d, s, v.materials, actor, session);
      await syncLedger(d, s, session);
      await log(d, actor, `Updated ${s.name}`); await d.save({ session });
    });
  },
  async confirmStage(id: string, stageId: string, actor: Actor) {
    return tx(async (session) => {
      const d = await load(id, session); editable(d);
      const s = d.stages.find((x: any) => x.id === stageId);
      if (!s) fail("Stage not found.", 404);
      if (s.final) fail("The Stock stage is completed through final stock entry.");
      if (s.status === "Completed") fail("This stage is already completed.");
      const blocker = d.stages.find((x: any) => x.order < s.order && x.required && x.status !== "Completed");
      if (blocker) fail(`Complete ${blocker.name} first.`);
      s.set({ status: "Completed", completedDate: new Date(), updatedBy: actor.name, updatedAt: new Date() });
      await log(d, actor, `Completed ${s.name}`); await d.save({ session });
    });
  },
  async cancelWork(id: string, stageId: string, actor: Actor) {
    return tx(async (session) => {
      const d = await load(id, session); editable(d);
      const s = d.stages.find((x: any) => x.id === stageId);
      if (!s) fail("Stage not found.", 404);
      if (s.status === "Completed") fail("Completed stages can't be cancelled.");
      s.set({ status: "Pending", supplierId: undefined, qty: undefined, rate: undefined, startDate: undefined, updatedBy: actor.name, updatedAt: new Date() });
      await syncLedger(d, s, session);
      await log(d, actor, `Cancelled work on ${s.name} (supplier entry reversed)`); await d.save({ session });
    });
  },
  async addCustomStage(id: string, name: string, actor: Actor) {
    const d = await load(id); editable(d);
    const n = String(name).trim();
    if (n.length < 2) fail("Enter a stage name.");
    if (d.stages.some((x: any) => x.name.toLowerCase() === n.toLowerCase())) fail("This design already has a stage with that name.", 409);
    d.stages.splice(d.stages.length - 1, 0, { id: uid(), name: n, order: 0, custom: true, required: true, final: false, status: "Pending", updatedBy: actor.name, updatedAt: new Date() });
    d.stages.forEach((x: any, i: number) => { x.order = i; });
    await log(d, actor, `Added custom stage ${n}`); await d.save();
  },
  /** Takes a stage out of this design: its supplier cost is reversed (the history stays) and the stock it used goes back. */
  async removeStage(id: string, stageId: string, actor: Actor) {
    return tx(async (session) => {
      const d = await load(id, session); editable(d);
      const idx = d.stages.findIndex((x: any) => x.id === stageId);
      if (idx < 0) fail("Stage not found.", 404);
      const s = d.stages[idx];
      if (s.final) fail("The Stock stage can't be deleted.");
      await syncMaterials(d, s, [], actor, session);
      await Ledger.updateOne({ stageId: s.id, status: "active" }, { $set: { status: "cancelled" } }, { session });
      const name = s.name;
      d.stages.splice(idx, 1);
      d.stages.forEach((x: any, i: number) => { x.order = i; });
      await log(d, actor, `Deleted stage ${name}`); await d.save({ session });
    });
  },
  /** Deletes a design that is not in stock yet: all its supplier costs are reversed and the stock its stages used goes back. */
  async remove(id: string, actor: Actor) {
    return tx(async (session) => {
      const d = await load(id, session);
      if (d.status === "achieved") fail("This design is already in stock, so it can't be deleted. Adjust the stock instead.", 409);
      for (const s of d.stages) await syncMaterials(d, s, [], actor, session);
      await Ledger.updateMany({ designId: String(d._id), status: "active" }, { $set: { status: "cancelled" } }, { session });
      await Design.deleteOne({ _id: d._id }, { session });
      await act(actor, `Deleted design ${d.no} (${d.name})`);
    });
  },
  /** Once only: creates the stock item and its production movement, then marks the design Achieved. */
  async finalize(id: string, qty: number, actor: Actor) {
    return tx(async (session) => {
      const d = await load(id, session);
      if (d.status === "achieved") fail("Final stock was already confirmed for this design.", 409);
      if (!isReady(d)) fail("Complete all required stages before final stock entry.");
      if (!Number.isInteger(qty) || qty <= 0) fail("Enter the finished quantity as a whole number.");
      const code = `DSN-${d.no.slice(2)}`;
      const cost = r2(sum(d.stages.map((x: any) => x.amount ?? 0))); // what the suppliers charged for this design
      const [item] = await StockItem.create([{ code, codeKey: code.toLowerCase(), name: d.name, category: "Finished Goods", qty: 0, unit: "pcs", min: 0, purchaseRate: r2(cost / qty), sellingRate: 0, designNo: d.no, photo: d.photos?.[0], notes: d.description || undefined, createdAt: new Date() }], { session });
      await applyMovement(session, String(item._id), "production", qty, "design", String(d._id), { note: `Final stock for ${d.no}`, by: actor.name });
      const fin = d.stages[d.stages.length - 1];
      fin.set({ status: "Completed", completedDate: new Date(), updatedBy: actor.name, updatedAt: new Date() });
      d.set({ status: "achieved", finalQty: qty, achievedAt: new Date() });
      await log(d, actor, `Final stock confirmed: ${qty} units added to stock`); await d.save({ session });
    });
  },
};
