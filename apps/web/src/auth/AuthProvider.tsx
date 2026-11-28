import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { SessionUser } from "../api/types";
import { onRules, setRules } from "../lib/permissions";

const IDLE_MS = 30 * 60 * 1000; // matches the server session length
interface AuthCtx { user: SessionUser | null; login: (e: string, p: string) => Promise<void>; logout: () => void }
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => onRules(() => tick((n) => n + 1)), []);

  // The session lives in an HTTP-only cookie, so ask the server who is signed in.
  useEffect(() => { api.auth.me().then(setUser).catch(() => setUser(null)).finally(() => setReady(true)); }, []);
  useEffect(() => { if (user) api.access.get().then(setRules).catch(() => {}); }, [user]);

  const logout = useCallback(() => { api.auth.logout().catch(() => {}); qc.clear(); setUser(null); }, [qc]);
  const login = async (email: string, password: string) => {
    const u = await api.auth.login(email, password);
    qc.clear();
    setUser(u);
  };

  // Any 401 from the server means the session ended.
  useEffect(() => {
    const f = () => { sessionStorage.setItem("erp.expired", "1"); qc.clear(); setUser(null); };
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
  return <Ctx.Provider value={{ user, login, logout }}>{children}</Ctx.Provider>;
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
