// Stock report: category-wise, with opening, in, out and balance quantity. The value column is optional.
import type { MovementRow, StockItem } from "../api/types";
import type { ReportTable } from "./exportReport";
import { dayOf, longDay, periodText, r2, type Period } from "./khata";
import { gridPdf, rs } from "./khataPdf";

const q = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
const unit = (u: string) => (u === "meters" ? "mtr" : u);
/** Quantities of different units are never added together: "1,200 mtr + 40 pcs". */
const total = <T,>(list: T[], u: (x: T) => string, n: (x: T) => number) => {
  const m = new Map<string, number>();
  list.forEach((x) => m.set(u(x), r2((m.get(u(x)) ?? 0) + n(x))));
  return [...m].map(([k, v]) => `${q(v)} ${unit(k)}`).join(" + ") || "0";
};

export function stockReport(items: StockItem[], moves: MovementRow[], period: Period, opt: { value: boolean; details: boolean }): ReportTable {
  if (!items.length) throw new Error("There are no stock items to report.");
  const data = items.map((item) => {
    const mine = moves.filter((m) => m.itemId === item.id).sort((a, b) => a.date.localeCompare(b.date));
    // worked backwards from today's quantity, so the report always agrees with the stock screen
    const closing = r2(item.qty - mine.filter((m) => period.to && dayOf(m.date) > period.to).reduce((s, m) => s + m.qty, 0));
    const inside = mine.filter((m) => (!period.from || dayOf(m.date) >= period.from) && (!period.to || dayOf(m.date) <= period.to));
    const qtyIn = r2(inside.reduce((s, m) => s + Math.max(0, m.qty), 0)), qtyOut = r2(inside.reduce((s, m) => s + Math.max(0, -m.qty), 0));
    return { item, inside, closing, qtyIn, qtyOut, opening: r2(closing - qtyIn + qtyOut), value: r2(closing * item.purchaseRate) };
  });
  type D = (typeof data)[number];
  const cats = [...new Set(data.map((d) => d.item.category))].sort();
  const sum = (list: D[], k: "opening" | "qtyIn" | "qtyOut" | "closing") => total(list, (d) => d.item.unit, (d) => d[k]);
  const worth = (list: D[]) => r2(list.reduce((s, d) => s + d.value, 0));
  const v = <T,>(x: T) => (opt.value ? [x] : []);

  const head = opt.details ? ["Date", "Details", "Inward", "Outward", "Balance", ...v("Balance value")] : ["Item", "Opening", "Inward", "Outward", "Net balance", ...v("Balance value")];
  const cols = head.length;
  const band = (text: string, fill: number) => [{ content: text, colSpan: cols, styles: { fontStyle: "bold" as const, fillColor: [fill, fill, fill] as [number, number, number] } }];
  const strong = (cells: string[]) => cells.map((content) => ({ content, styles: { fontStyle: "bold" as const } }));
  const body: ({ content: string; colSpan?: number; styles?: object } | string)[][] = [];
  const rows: (string | number)[][] = []; // the same report for Excel and print

  for (const c of cats) {
    const list = data.filter((d) => d.item.category === c);
    body.push(band(c, 232));
    for (const d of list) {
      const u = unit(d.item.unit), name = `${d.item.name} (${d.item.code})`;
      if (!opt.details) {
        body.push([name, `${q(d.opening)} ${u}`, `${q(d.qtyIn)} ${u}`, `${q(d.qtyOut)} ${u}`, `${q(d.closing)} ${u}`, ...v(rs(d.value))]);
        rows.push([c, name, u, d.opening, d.qtyIn, d.qtyOut, d.closing, ...v(d.value)]);
        continue;
      }
      body.push(band(name, 245));
      let bal = d.opening;
      body.push(["", "Opening balance", "", "", `${q(bal)} ${u}`, ...v(rs(bal * d.item.purchaseRate))]);
      rows.push([c, name, "", "Opening balance", "", "", bal, ...v(r2(bal * d.item.purchaseRate))]);
      for (const m of d.inside) {
        bal = r2(bal + m.qty);
        const what = m.note || `${m.type.replace(/_/g, " ")} (${m.sourceType})`;
        body.push([longDay(dayOf(m.date)), what, m.qty > 0 ? `${q(m.qty)} ${u}` : "", m.qty < 0 ? `${q(-m.qty)} ${u}` : "", `${q(bal)} ${u}`, ...v(rs(bal * d.item.purchaseRate))]);
        rows.push([c, name, dayOf(m.date), what, m.qty > 0 ? m.qty : "", m.qty < 0 ? -m.qty : "", bal, ...v(r2(bal * d.item.purchaseRate))]);
      }
      body.push(strong(["", "Item total", `${q(d.qtyIn)} ${u}`, `${q(d.qtyOut)} ${u}`, `${q(d.closing)} ${u}`, ...v(rs(d.value))]));
    }
    body.push(strong(opt.details
      ? ["", `${c} total`, sum(list, "qtyIn"), sum(list, "qtyOut"), sum(list, "closing"), ...v(rs(worth(list)))]
      : [`${c} total`, sum(list, "opening"), sum(list, "qtyIn"), sum(list, "qtyOut"), sum(list, "closing"), ...v(rs(worth(list)))]));
  }

  const boxes = [
    { label: "Opening balance", value: sum(data, "opening") }, { label: "Total inward", value: sum(data, "qtyIn") },
    { label: "Total outward", value: sum(data, "qtyOut") }, { label: "Net balance", value: sum(data, "closing") },
    ...v({ label: "Stock value (at cost)", value: rs(worth(data)) }),
  ];
  const title = opt.details ? "Stock Statement" : "Stock Report";
  const subtitle = `${periodText(period)} | ${cats.length === 1 ? cats[0] : "All stock, category-wise"} | ${items.length} items`;
  return {
    title, subtitle,
    columns: opt.details ? ["Category", "Item", "Date", "Details", "Inward", "Outward", "Balance", ...v("Balance value")] : ["Category", "Item", "Unit", "Opening", "Inward", "Outward", "Net balance", ...v("Balance value")],
    rows, moneyCols: opt.value ? [7] : [], summary: boxes.map((b) => [b.label, b.value] as [string, string]),
    pdf: () => gridPdf({
      title, subtitle, boxes, head, body,
      foot: [opt.details ? ["", "Grand total", sum(data, "qtyIn"), sum(data, "qtyOut"), sum(data, "closing"), ...v(rs(worth(data)))] : ["Grand total", sum(data, "opening"), sum(data, "qtyIn"), sum(data, "qtyOut"), sum(data, "closing"), ...v(rs(worth(data)))]],
      rightCols: head.map((_, i) => i).filter((i) => i >= (opt.details ? 2 : 1)),
      tint: { 2: "in", 3: "out" },
      widths: opt.details ? { 0: 22 } : undefined,
    }),
  };
}
