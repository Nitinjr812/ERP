import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";

type Tone = "ok" | "bad";
const Ctx = createContext<(msg: string, tone?: Tone) => void>(() => {});
export const useToast = () => ({ toast: useContext(Ctx) });

function SavingPill() {
  const saving = useIsMutating();
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [saving]);
  return saving ? <div role="status" className="glass-strong pointer-events-none fixed right-3 top-3 z-[80] rounded-full border px-3 py-1.5 text-xs font-medium shadow-lg" style={{ marginTop: "env(safe-area-inset-top)" }}>Saving…</div> : null;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; tone: Tone }[]>([]);
  const push = useCallback((msg: string, tone: Tone = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg, tone }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3800);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <SavingPill />
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center gap-2 p-4" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }} aria-live="polite">
        {items.map((i) => (
          <div key={i.id} role="status" className="glass-strong fade-in pointer-events-auto max-w-sm rounded-xl border px-4 py-3 text-sm font-medium shadow-lg"
            style={{ borderLeft: `3px solid var(--${i.tone === "ok" ? "ok" : "bad"})` }}>
            {i.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/** Runs an API call, refreshes the listed queries, and reports success or the error as a toast. */
export function useAction<V, R>(fn: (v: V) => Promise<R>, o: { keys: string[][]; ok?: string; done?: (r: R) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    networkMode: "always", // offline must fail with a message, not wait silently
    mutationFn: (v: V) => {
      if (!navigator.onLine) throw new Error("You are offline. Reconnect to save this change.");
      return fn(v);
    },
    onSuccess: (r) => {
      o.keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      if (o.ok) toast(o.ok);
      o.done?.(r);
    },
    onError: (e) => { o.keys.forEach((k) => qc.invalidateQueries({ queryKey: k })); toast(e instanceof Error ? e.message : "Something went wrong. Try again.", "bad"); },
  });
}
