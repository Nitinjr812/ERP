// Mongoose plugin for every collection that belongs to a branch (customers, designs, stock, invoices, employees ...).
// It adds a branchId to each record and silently limits every read, update, delete and aggregate to the current branch.
import type { Schema } from "mongoose";
import { currentBranch, isUnscoped } from "./context.js";

const READS = ["find", "findOne", "findOneAndUpdate", "findOneAndDelete", "findOneAndReplace", "countDocuments", "distinct", "updateMany", "deleteMany"] as const;

export function tenant(schema: Schema<any>) {
  schema.add({ branchId: { type: String, index: true } });
  const scope = function (this: any) { if (!isUnscoped()) this.where({ branchId: currentBranch() }); };
  for (const op of READS) schema.pre(op as any, scope);
  for (const op of ["updateOne", "deleteOne"] as const) schema.pre(op as any, { document: false, query: true } as any, scope);
  schema.pre("aggregate", function (this: any) { if (!isUnscoped()) this.pipeline().unshift({ $match: { branchId: currentBranch() } }); });
  schema.pre("validate", function (this: any, next: () => void) { if (this.isNew && !this.branchId && !isUnscoped()) this.branchId = currentBranch(); next(); });
  schema.pre("insertMany", function (next: () => void, docs: any) {
    if (!isUnscoped()) for (const d of Array.isArray(docs) ? docs : [docs]) if (d && !d.branchId) d.branchId = currentBranch();
    next();
  });
}
