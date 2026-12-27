import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { api } from "../api";
import { Badge, Skeleton } from "../components/ui";
import { Avatar, inp, StateBox } from "../components/ui/kit";
import { ReportButton, SummaryStrip } from "../components/ui/report";
import { inr, type ReportTable } from "../lib/exportReport";
import { money, num, shortDate } from "../lib/format";

/** One stock item's statement: what was made or bought, what was sold (with the bill number), and the balance after each line. */
export default function StockItem() {
  const { id = "" } = useParams();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["stock-statement", id, from, to], queryFn: () => api.stock.statement(id, from || undefined, to || undefined) });
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <StateBox kind="error" text="This item could not be loaded." onRetry={refetch} />;
  const { item, lines } = data, u = item.unit;

  const build = (): ReportTable => ({
    title: `Stock statement: ${item.name}`,
    subtitle: [item.code, item.designNo ? `Design ${item.designNo}` : "", item.category, from || to ? `Period: ${from || "start"} to ${to || "today"}` : "All dates"].filter(Boolean).join(" · "),
    columns: ["Date", "Particulars", `In (${u})`, `Out (${u})`, `Balance (${u})`],
    rows: [...(from ? [["", "Opening balance", "", "", data.openingQty] as (string | number)[]] : []), ...lines.map((l) => [shortDate(l.date), l.particulars, l.qtyIn || "", l.qtyOut || "", l.balance] as (string | number)[])],
    headerPhoto: item.photo,
    summary: [["Total in", `${num(data.totalIn)} ${u}`], ["Total out", `${num(data.totalOut)} ${u}`], ["Stock now", `${num(data.currentQty)} ${u}`], ["Value at cost", inr(data.valueCost)], ["Value at selling rate", inr(data.valueSelling)]],
  });

  return (
    <div className="space-y-5">
      <Link to="/stock" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={16} />Stock</Link>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={item.name} src={item.photo} size={64} />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{item.name}</h1>
            <p className="truncate text-sm text-muted">{item.code} · {item.category}{item.designNo ? ` · ${item.designNo}` : ""}</p>
            {item.notes && <p className="mt-1 text-sm text-muted">{item.notes}</p>}
          </div>
        </div>
        <ReportButton build={build} />
      </header>

      <SummaryStrip items={[{ label: "In stock now", value: `${num(data.currentQty)} ${u}` }, { label: "Value at cost", value: money(data.valueCost) }, { label: "Value at selling rate", value: money(data.valueSelling), tone: "ok" }]} />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted">From<input className={`${inp} mt-1`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs text-muted">To<input className={`${inp} mt-1`} type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>

      {lines.length === 0 ? <StateBox kind="empty" text="Nothing was added or removed in this period." /> : (
        <div className="glass overflow-hidden rounded-2xl border">
          <div className="hidden grid-cols-[100px_1fr_90px_90px_110px] gap-3 border-b border-border px-5 py-2.5 text-xs font-medium text-muted md:grid"><span>Date</span><span>Particulars</span><span className="text-right">In</span><span className="text-right">Out</span><span className="text-right">Balance</span></div>
          {from && <div className="flex justify-between border-b border-border px-5 py-3 text-sm text-muted"><span>Opening balance</span><span className="tabular-nums font-medium text-fg">{num(data.openingQty)} {u}</span></div>}
          <ul>
            {lines.map((l) => (
              <li key={l.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 border-t border-border px-5 py-3 first:border-t-0 md:grid-cols-[100px_1fr_90px_90px_110px]">
                <span className="order-2 text-xs text-muted md:order-none md:text-sm">{shortDate(l.date)}</span>
                <span className="order-1 text-sm font-medium md:order-none">{l.particulars}</span>
                <span className="order-3 text-right text-sm font-semibold tabular-nums md:hidden" style={{ color: l.qtyIn ? "var(--ok)" : "var(--bad)" }}>{l.qtyIn ? `+${num(l.qtyIn)}` : `−${num(l.qtyOut)}`}</span>
                <span className="hidden text-right text-sm font-semibold tabular-nums md:block" style={{ color: "var(--ok)" }}>{l.qtyIn ? `+${num(l.qtyIn)}` : ""}</span>
                <span className="hidden text-right text-sm font-semibold tabular-nums md:block" style={{ color: "var(--bad)" }}>{l.qtyOut ? `−${num(l.qtyOut)}` : ""}</span>
                <span className="order-4 text-right text-sm tabular-nums md:order-none"><span className="text-xs text-muted md:hidden">Balance </span>{num(l.balance)} {u}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-2 px-5 py-3.5 text-sm">
            <span><b>{num(data.closingQty)} {u}</b> in stock{from || to ? " at the end of this period" : ""}</span>
            <span className="text-muted">worth <b className="text-fg">{money(data.closingQty * item.purchaseRate)}</b> at cost{item.sellingRate ? <> · <b className="text-fg">{money(data.closingQty * item.sellingRate)}</b> at selling rate</> : null}</span>
          </div>
        </div>
      )}
      {item.designNo && <p className="text-xs text-muted"><Badge tone="muted">Design {item.designNo}</Badge> This stock was made from that design.</p>}
    </div>
  );
}
