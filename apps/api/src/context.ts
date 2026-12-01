// Which branch is this request working in? Held per request (AsyncLocalStorage) so every database call can be scoped
// automatically, without each service having to remember to add a branch filter.
import { AsyncLocalStorage } from "node:async_hooks";

interface Ctx { branchId?: string; unscoped?: boolean }
const als = new AsyncLocalStorage<Ctx>();
let testBranch: string | undefined;

/** Runs fn with all branch-scoped data limited to this branch. */
export const runInBranch = <T>(branchId: string, fn: () => T): T => als.run({ branchId }, fn);
/** For maintenance scripts only (seed, migrations, backups): sees every branch. Never used by request handlers. */
export const runUnscoped = <T>(fn: () => T): T => als.run({ unscoped: true }, fn);
export const isUnscoped = () => als.getStore()?.unscoped === true;

/** The branch of the current request. Throws if there is none, so a forgotten context can never leak another branch's data. */
export function currentBranch(): string {
  const id = als.getStore()?.branchId ?? (process.env.NODE_ENV === "test" ? testBranch : undefined);
  if (!id) throw new Error("No branch is selected for this operation.");
  return id;
}
/** Tests only: the branch used by direct service calls that are not inside a request. Ignored outside NODE_ENV=test. */
export const setTestBranch = (id?: string) => { testBranch = id; };
