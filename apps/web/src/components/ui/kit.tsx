import { useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, ImagePlus, Inbox, X } from "lucide-react";
import { readImage } from "../../lib/files";
import { useToast } from "./toast";

export const inp = "h-11 w-full rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none placeholder:text-muted focus:border-accent";
export const area = "w-full rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-sm outline-none placeholder:text-muted focus:border-accent";
export const btnP = "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg disabled:opacity-60";
export const btnG = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-medium hover:bg-surface-2 disabled:opacity-60";
export const btnD = "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--bad)] px-4 text-sm font-semibold text-white disabled:opacity-60";
export const bad = { color: "var(--bad)" };

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs" style={bad}>{error}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }} role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-black/55" onClick={onClose} />
      <div className={`glass-strong pop-in relative flex max-h-[88dvh] w-full flex-col rounded-2xl border ${wide ? "md:max-w-2xl" : "md:max-w-lg"}`}>
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-muted hover:text-fg"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Confirm({ title, body, label, danger, busy, onConfirm, onClose }: {
  title: string; body: ReactNode; label: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-muted">{body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className={btnG} onClick={onClose}>Cancel</button>
        <button className={danger ? btnD : btnP} disabled={busy} onClick={onConfirm}>{label}</button>
      </div>
    </Modal>
  );
}

export function StateBox({ kind, text, onRetry, action }: { kind: "empty" | "error"; text: string; onRetry?: () => void; action?: ReactNode }) {
  const Icon = kind === "error" ? AlertTriangle : Inbox;
  return (
    <div role={kind === "error" ? "alert" : undefined} className="glass grid place-items-center rounded-2xl border border-dashed px-6 py-14 text-center">
      <Icon size={28} className="text-muted" />
      <p className="mt-3 text-sm font-medium">{text}</p>
      <div className="mt-4">{kind === "error" && onRetry ? <button className={btnP} onClick={onRetry}>Try again</button> : action}</div>
    </div>
  );
}

export function Avatar({ name, src, size = 40 }: { name: string; src?: string; size?: number }) {
  const ini = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return src
    ? <img loading="lazy" decoding="async" src={src} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span className="grid shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold" style={{ width: size, height: size }}>{ini}</span>;
}

export function PhotoInput({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => ref.current?.click()} aria-label="Choose photo" className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-border text-muted">
        {value ? <img loading="lazy" decoding="async" src={value} alt="" className="h-full w-full object-cover" /> : <ImagePlus size={22} />}
      </button>
      <p className="text-xs text-muted">Take a photo or choose one. JPG, PNG or WebP. It is resized automatically.</p>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        try { onChange(await readImage(f)); } catch (err) { toast(err instanceof Error ? err.message : "Upload failed.", "bad"); }
      }} />
    </div>
  );
}
