import type { QueryClient } from "@tanstack/react-query";
import type { Branch, SessionUser } from "../api/types";

// A copy of the main lists is kept on this phone so the app shows data the moment it opens, then refreshes from the server.
const SESSION = "erp.session", CACHE = "erp.cache.";
const KEEP = ["customers", "suppliers", "supplier", "stock", "designs", "cashbook", "dashboard", "settings", "stock-categories", "supplier-categories"];

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? "null") as T; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked: the app still works */ } };

export const savedSession = () => read<{ user: SessionUser; branches: Branch[] }>(SESSION);
export const saveSession = (user: SessionUser, branches: Branch[]) => write(SESSION, { user, branches });

let stopSaving = () => {};
export function stopCache() { stopSaving(); stopSaving = () => {}; }

/** Puts this user's saved lists for this branch back, then keeps the copy up to date. */
export function startCache(qc: QueryClient, userId: string, branchId: string) {
  stopCache();
  const key = `${CACHE}${userId}.${branchId}`;
  for (const [k, data, at] of read<[unknown[], unknown, number][]>(key) ?? []) {
    if (qc.getQueryData(k) === undefined) qc.setQueryData(k, data, { updatedAt: at });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = qc.getQueryCache().subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(() => write(key, qc.getQueryCache().getAll()
      .filter((q) => KEEP.includes(String(q.queryKey[0])) && q.state.data !== undefined)
      .map((q) => [q.queryKey, q.state.data, q.state.dataUpdatedAt])), 1000);
  });
  stopSaving = () => { clearTimeout(timer); unsubscribe(); };
}

/** Removes everything kept on the phone (sign out, session ended). */
export function wipeCache() {
  stopCache();
  try { Object.keys(localStorage).filter((k) => k === SESSION || k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k)); } catch { /* nothing kept */ }
}
