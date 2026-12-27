import { CashEntry } from "../models.js";
import { r2, sum } from "../calc.js";
import { fail, type Actor } from "../http.js";
import { act } from "./admin.js";

const dateOk = (s: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !isNaN(+d) && d.toISOString().slice(0, 10) === s; };
/** A calendar day in Indian time, as a range of instants. */
const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);

/** Called by the places that take or give money (bill payments, supplier payments, purchases). Posting the same payment twice does nothing. */
export async function postCash(session: any, o: { date: Date; type: "in" | "out"; amount: number; mode?: string; party?: string; partyId?: string; partyType?: "customer" | "supplier"; note?: string; source: string; sourceId: string; by: string }) {
  if (await CashEntry.exists({ source: o.source, sourceId: o.sourceId }).session(session ?? null)) return;
  await CashEntry.create([{ date: o.date, type: o.type, amount: r2(o.amount), mode: o.mode || "Cash", party: o.party, partyId: o.partyId, partyType: o.partyType, note: o.note, source: o.source, sourceId: o.sourceId, createdBy: o.by, createdAt: new Date() }], session ? { session } : undefined);
}

const net = (rows: any[]) => r2(sum(rows.map((r) => (r.type === "in" ? r.amount : -r.amount))));

export const cashbook = {
  /** Opening balance, money in, money out and closing balance for a range of days, with every entry. */
  async range(from: string, to: string) {
    if (!dateOk(from) || !dateOk(to)) fail("Choose valid dates.");
    if (from > to) fail("The start date is after the end date.");
    const [before, rows] = await Promise.all([CashEntry.find({ date: { $lt: dayStart(from) } }), CashEntry.find({ date: { $gte: dayStart(from), $lte: dayEnd(to) } }).sort({ date: 1, createdAt: 1 })]);
    const opening = net(before);
    const totalIn = r2(sum(rows.filter((r) => r.type === "in").map((r) => r.amount)));
    const totalOut = r2(sum(rows.filter((r) => r.type === "out").map((r) => r.amount)));
    let run = opening;
    const entries = rows.map((r) => { run = r2(run + (r.type === "in" ? r.amount : -r.amount)); return { ...r.toJSON(), balance: run, locked: r.source !== "manual" }; });
    return { from, to, opening, totalIn, totalOut, closing: r2(opening + totalIn - totalOut), entries };
  },
  async add(v: { type: "in" | "out"; amount: number; date: string; mode: string; party?: string; note?: string }, actor: Actor) {
    if (!(v.amount > 0)) fail("Enter an amount greater than zero.");
    const d = new Date(v.date);
    if (isNaN(+d)) fail("Choose a valid date.");
    const e = await CashEntry.create({ date: d, type: v.type, amount: r2(v.amount), mode: v.mode, party: v.party?.trim() || undefined, partyType: undefined, note: v.note?.trim() || undefined, source: "manual", createdBy: actor.name, createdAt: new Date() });
    await act(actor, `Cash ${v.type === "in" ? "in" : "out"} of ${v.amount}${v.party ? ` (${v.party})` : ""}`);
    return e.toJSON();
  },
  async update(id: string, v: { type: "in" | "out"; amount: number; date: string; mode: string; party?: string; note?: string }, actor: Actor) {
    const e = await CashEntry.findById(id);
    if (!e) fail("Entry not found.", 404);
    if (e!.source !== "manual") fail("This entry comes from a payment. Change it where the payment was made.");
    if (!(v.amount > 0)) fail("Enter an amount greater than zero.");
    Object.assign(e, { type: v.type, amount: r2(v.amount), date: new Date(v.date), mode: v.mode, party: v.party?.trim() || undefined, note: v.note?.trim() || undefined });
    await e!.save(); await act(actor, `Edited a cash book entry`);
  },
  async remove(id: string, actor: Actor) {
    const e = await CashEntry.findById(id);
    if (!e) fail("Entry not found.", 404);
    if (e!.source !== "manual") fail("This entry comes from a payment, so it can't be deleted here.");
    await e!.deleteOne(); await act(actor, `Deleted a cash book entry of ${e!.amount}`);
  },
};
