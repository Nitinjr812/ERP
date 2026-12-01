import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BookOpen, Boxes, Plus, Receipt, Truck, UserPlus } from "lucide-react";
import { api } from "../api";
import type { WorkStatus } from "../api/types";
import { Badge, EmptyRow, Panel, Row, Skeleton } from "../components/ui";
import { money, num, shortDate } from "../lib/format";
import CheckInCard from "../components/CheckInCard";

const ACTIONS = [
  { to: "/customers", label: "Add Customer", icon: UserPlus },
  { to: "/suppliers", label: "Add Supplier", icon: Truck },
  { to: "/designs", label: "Create Design", icon: BookOpen },
  { to: "/stock", label: "Add Stock", icon: Boxes },
  { to: "/billing", label: "Create Bill", icon: Receipt },
];
const tone = (s: WorkStatus) => (s === "On Hold" ? "bad" : s === "In Progress" ? "warn" : s === "Completed" ? "ok" : "muted");

export default function Dashboard() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["dashboard"], queryFn: api.dashboard.get });
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-6">
      <CheckInCard />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted">{today}</p>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {ACTIONS.map(({ to, label, icon: Icon }) => (
            <Link key={label} to={to} className="glass flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium hover:bg-surface-2">
              <Plus size={14} className="text-muted" /><Icon size={16} />{label}
            </Link>
          ))}
        </div>
      </header>

      {isError && (
        <div role="alert" className="glass flex items-center justify-between gap-4 rounded-2xl border p-5">
          <p className="flex items-center gap-2 text-sm"><AlertTriangle size={18} style={{ color: "var(--bad)" }} />Dashboard data could not be loaded.</p>
          <button onClick={() => refetch()} className="h-9 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg">Try again</button>
        </div>
      )}

      {isLoading && (
        <>
          <Skeleton className="h-40" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
          <div className="grid gap-4 lg:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-56" />)}</div>
        </>
      )}

      {data && (
        <>
          {/* Production pipeline: the one signature element, showing where in-process designs sit. */}
          <section className="glass rounded-2xl border p-5" aria-label="Production pipeline">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold">Production pipeline</h2>
              <span className="text-xs text-muted">{data.stats.inProcess} designs in process</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {data.pipeline.map(({ stage, count }) => {
                const max = Math.max(...data.pipeline.map((p) => p.count), 1);
                return (
                  <Link key={stage} to={`/designs?stage=${encodeURIComponent(stage)}`} className="group flex min-w-[78px] flex-1 flex-col items-center gap-2 rounded-xl px-1 py-2 hover:bg-surface-2">
                    <span className="text-2xl font-semibold tabular-nums">{count}</span>
                    <span className="flex h-14 w-full items-end">
                      <span className="w-full rounded-t-md" style={{ height: `${8 + (count / max) * 92}%`, background: count ? "var(--accent)" : "var(--border)", opacity: count ? 1 : 0.7 }} />
                    </span>
                    <span className="h-8 text-center text-[11px] leading-tight text-muted">{stage}</span>
                  </Link>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Customers", num(data.stats.customers)],
              ["Suppliers", num(data.stats.suppliers)],
              ["Total designs", num(data.stats.designs)],
              ["In process", num(data.stats.inProcess)],
              ["Achieved", num(data.stats.achieved)],
              ["Stock on hand", `${num(data.stats.stockUnits)} units`],
              ["Total sales", money(data.stats.totalSales)],
              ["Pending payments", money(data.stats.pendingPayments)],
            ].map(([label, value], i) => (
              <div key={label} className="glass rounded-2xl border p-4">
                <p className="text-xs text-muted">{label}</p>
                <p className="mt-1.5 truncate text-xl font-semibold tabular-nums" style={i === 7 ? { color: "var(--warn)" } : undefined}>{value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Pending production work" to="/designs">
              {data.pendingWork.length === 0 ? <EmptyRow text="No pending work. Everything is on track." /> : (
                <ul>{data.pendingWork.slice(0, 5).map((d) => (
                  <Row key={d.id} title={`${d.no} · ${d.name}`} sub={`${d.stage}${d.supplier ? ` · ${d.supplier}` : ""}`} right={<Badge tone={tone(d.workStatus)}>{d.workStatus}</Badge>} />
                ))}</ul>
              )}
            </Panel>
            <Panel title="Low stock alerts" to="/stock">
              {data.lowStock.length === 0 ? <EmptyRow text="All items are above their minimum level." /> : (
                <ul>{data.lowStock.map((i) => (
                  <Row key={i.id} title={i.name} sub={`${i.code} · minimum ${num(i.min)} ${i.unit}`} right={<Badge tone="bad">{num(i.qty)} {i.unit}</Badge>} />
                ))}</ul>
              )}
            </Panel>
            <Panel title="Recent sales" to="/billing">
              {data.recentSales.length === 0 ? <EmptyRow text="No invoices yet. Create your first bill." /> : (
                <ul>{data.recentSales.map((s) => (
                  <Row key={s.id} title={s.customer} sub={`${s.no} · ${shortDate(s.date)}`}
                    right={<><p className="font-medium tabular-nums">{money(s.total)}</p><Badge tone={s.payStatus === "Paid" ? "ok" : s.payStatus === "Partially Paid" ? "warn" : "bad"}>{s.payStatus}</Badge></>} />
                ))}</ul>
              )}
            </Panel>
            <Panel title="Recent supplier transactions" to="/suppliers">
              {data.recentSupplierTxns.length === 0 ? <EmptyRow text="No supplier work or payments yet." /> : (
                <ul>{data.recentSupplierTxns.map((t) => (
                  <Row key={t.id} title={t.supplier} sub={`${t.designNo} · ${t.stage} · ${shortDate(t.date)}`}
                    right={<><p className="font-medium tabular-nums">{money(t.amount)}</p><Badge tone={t.type === "work" ? "muted" : "ok"}>{t.type === "work" ? "Work charge" : "Payment"}</Badge></>} />
                ))}</ul>
              )}
            </Panel>
            <Panel title="Recent designs" to="/designs">
              <ul>{data.recentDesigns.map((d) => (
                <Row key={d.id} title={`${d.no} · ${d.name}`} sub={`${num(d.qty)} units · ${shortDate(d.createdAt)}`} right={<Badge tone={d.status === "achieved" ? "ok" : "warn"}>{d.status === "achieved" ? "Achieved" : d.stage}</Badge>} />
              ))}</ul>
            </Panel>
            <Panel title="Recent customers" to="/customers">
              <ul>{data.recentCustomers.map((c) => (
                <Row key={c.id} title={c.name} sub={c.city} right={<span className="text-xs text-muted">{shortDate(c.createdAt)}</span>} />
              ))}</ul>
            </Panel>
            <Panel title="Recent activity" className="lg:col-span-2">
              <ul>{data.activities.map((a) => (
                <Row key={a.id} title={a.text} sub={a.user} right={<span className="text-xs text-muted">{shortDate(a.at)}</span>} />
              ))}</ul>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
