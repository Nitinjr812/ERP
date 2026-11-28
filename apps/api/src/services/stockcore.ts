import { StockItem, StockMovement } from "../models.js";
import { fail } from "../http.js";
import { r2 } from "../calc.js";

/**
 * The only place stock changes. Runs inside a transaction.
 * - The same (item, type, source) can only be applied once (checked here and by a unique index).
 * - A deduction is a single conditional update, so concurrent requests can't push stock below zero.
 */
export async function applyMovement(session: any, itemId: string, type: string, qty: number, sourceType: string, sourceId: string, o: { note?: string; allowNegative?: boolean; by: string }) {
  if (await StockMovement.exists({ itemId, type, sourceType, sourceId }).session(session)) return false;
  const filter: any = { _id: itemId };
  if (qty < 0 && !o.allowNegative) filter.qty = { $gte: -qty };
  const item = await StockItem.findOneAndUpdate(filter, { $inc: { qty } }, { new: true, session });
  if (!item) {
    const ex = await StockItem.findById(itemId).session(session);
    if (!ex) fail("Stock item not found.", 404);
    fail(`Not enough stock for ${ex!.name}. Available: ${ex!.qty} ${ex!.unit}.`);
  }
  item!.qty = r2(item!.qty);
  await StockMovement.create([{ itemId, type, qty, date: new Date(), by: o.by, sourceType, sourceId, note: o.note, balanceAfter: item!.qty }], { session });
  return true;
}
