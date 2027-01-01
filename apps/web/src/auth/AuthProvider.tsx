import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { Branch, SessionUser } from "../api/types";
import { saveSession, savedSession, startCache, stopCache, wipeCache } from "../lib/persist";
import { clearBranchId, setBranchId, storedBranch } from "../lib/branch";
import { onRules, setRules } from "../lib/permissions";

const IDLE_MS = 7 * 24 * 60 * 60 * 1000; // signed out after 7 days without use (the server cookie has the same length and renews on every request)
interface AuthCtx {
  user: SessionUser | null; login: (id: string, p: string) => Promise<void>; logout: () => void;
  /** Branches this person may see (everyone for a Super Admin, just their own for staff) and the one being worked in. */
  branches: Branch[]; branchId: string; setBranch: (id: string) => Promise<void>; reloadBranches: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchIdState] = useState("");
  const [, tick] = useState(0);
  useEffect(() => onRules(() => tick((n) => n + 1)), []);

  // The session lives in an HTTP-only cookie, so ask the server who is signed in.
  // The branch is chosen before the app is shown, so no page ever loads with another branch's header.
  const chooseBranch = useCallback(async (u: SessionUser, pending?: Promise<Branch[]>) => {
    const list = await (pending ?? api.branches.list());
    const stored = storedBranch();
    const pick = u.role === "Super Admin"
      ? (list.find((b) => b.id === stored && b.active) ?? list.find((b) => b.active) ?? list[0])
      : (list.find((b) => b.id === u.branchId) ?? list[0]);
    setBranches(list);
    if (pick) { setBranchId(pick.id); setBranchIdState(pick.id); }
    saveSession(u, list);
    startCache(qc, u.id, pick?.id ?? "");
  }, [qc]);
  useEffect(() => {
    // Open straight from the copy on this phone, then check with the server behind it.
    const saved = savedSession();
    if (saved) {
      const id = saved.user.role === "Super Admin" ? storedBranch() : saved.user.branchId ?? "";
      setBranchId(id); setBranchIdState(id); setBranches(saved.branches);
      startCache(qc, saved.user.id, id);
      setUser(saved.user); setReady(true);
    } else clearBranchId(); // the first request carries no branch, the server answers with its default
    const drop = () => { wipeCache(); qc.clear(); clearBranchId(); setUser(null); };
    api.auth.me().then(async (u) => {
      if (saved && saved.user.id !== u.id) drop();
      await chooseBranch(u); setUser(u);
    }).catch((e) => {
      if (saved && e instanceof Error && e.message.startsWith("Can't reach")) return; // no network: keep showing the saved copy
      drop();
    }).finally(() => setReady(true));
  }, [chooseBranch, qc]);
  useEffect(() => { if (user) api.access.get().then(setRules).catch(() => {}); }, [user]);

  const logout = useCallback(() => { api.auth.logout().catch(() => {}); wipeCache(); qc.clear(); clearBranchId(); setBranches([]); setUser(null); }, [qc]);
  const login = async (loginId: string, password: string) => {
    clearBranchId();
    const u = await api.auth.login(loginId, password);
    wipeCache(); qc.clear();
    await chooseBranch(u);
    setUser(u);
  };
  const setBranch = async (id: string) => {
    stopCache(); setBranchId(id); setBranchIdState(id);
    await qc.resetQueries();
    if (user) startCache(qc, user.id, id);
  };
  const reloadBranches = async () => { if (user) await chooseBranch(user); };

  // Any 401 from the server means the session ended.
  useEffect(() => {
    const f = () => { sessionStorage.setItem("erp.expired", "1"); wipeCache(); qc.clear(); setUser(null); };
    addEventListener("erp:unauthorized", f);
    return () => removeEventListener("erp:unauthorized", f);
  }, [qc]);

  useEffect(() => {
    if (!user) return;
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    const evs = ["click", "keydown", "touchstart", "mousemove"];
    evs.forEach((e) => addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => { if (Date.now() - last > IDLE_MS) { sessionStorage.setItem("erp.expired", "1"); logout(); } }, 30_000);
    return () => { clearInterval(t); evs.forEach((e) => removeEventListener(e, bump)); };
  }, [user, logout]);

  if (!ready) return <div className="grid min-h-full place-items-center text-sm text-muted">Loading…</div>;
  return <Ctx.Provider value={{ user, login, logout, branches, branchId, setBranch, reloadBranches }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const loc = useLocation();
  return user ? <>{children}</> : <Navigate to="/login" state={{ from: loc.pathname }} replace />;
}
