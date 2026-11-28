import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";

export const Skeleton = ({ className }: { className?: string }) => (
  <div className={clsx("animate-pulse rounded-md bg-surface-2", className)} />
);

export function Panel({ title, to, children, className }: { title: string; to?: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("glass rounded-2xl border p-5", className)}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {to && <Link to={to} className="text-xs text-muted hover:text-fg">View all</Link>}
      </div>
      {children}
    </section>
  );
}

export const Row = ({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) => (
  <li className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0">
    <div className="min-w-0">
      <p className="truncate text-sm font-medium">{title}</p>
      {sub && <p className="truncate text-xs text-muted">{sub}</p>}
    </div>
    {right && <div className="shrink-0 text-right text-sm">{right}</div>}
  </li>
);

export const EmptyRow = ({ text }: { text: string }) => <p className="py-6 text-center text-sm text-muted">{text}</p>;

type Tone = "ok" | "warn" | "bad" | "muted";
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const c = tone === "muted" ? "var(--muted)" : `var(--${tone})`;
  return (
    <span className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}>
      {children}
    </span>
  );
}
