// Every PDF in the app uses this Khatabook-style page: blue top bar, summary boxes, ruled table, page numbers.
import type { jsPDF as Doc } from "jspdf";
import type { CellHookData, RowInput, UserOptions } from "jspdf-autotable";
import { api } from "../api";
import { longDay, monthName, periodText, statement, today, type Line, type Period } from "./khata";

type RGB = [number, number, number];
const BLUE: RGB = [4, 63, 140], RED: RGB = [220, 20, 60], GREEN: RGB = [17, 128, 82], PINK: RGB = [253, 242, 244], MINT: RGB = [231, 243, 236], GREY: RGB = [249, 249, 249];
const M = 11;
/** Indian grouping. The built-in PDF fonts can't draw the rupee sign, so "Rs." is used. */
export const amt = (n: number) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
export const rs = (n: number) => `Rs. ${amt(n)}`;
const drcr = (n: number) => `${amt(Math.abs(n))}${n > 0 ? " Cr" : n < 0 ? " Dr" : ""}`;

export interface Box { label: string; value: string; color?: RGB; note?: string }

async function open(landscape = false) {
  const [{ jsPDF }, autoTable, settings] = await Promise.all([import("jspdf"), import("jspdf-autotable").then((m) => m.default), api.settings.get().catch(() => undefined)]);
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait" });
  return { doc, autoTable, company: settings?.company };
}
type Kit = Awaited<ReturnType<typeof open>>;
const width = (d: Doc) => d.internal.pageSize.getWidth();
const height = (d: Doc) => d.internal.pageSize.getHeight();

/** Title, dates and the row of totals. Returns where the table should start. */
function heading(doc: Doc, title: string, sub: string, boxes: Box[]) {
  const w = width(doc);
  doc.setTextColor(0).setFont("helvetica", "bold").setFontSize(15);
  doc.text(title, w / 2, 32, { align: "center", maxWidth: w - 60 });
  doc.setFont("helvetica", "normal").setFontSize(10).text(sub, w / 2, 38, { align: "center", maxWidth: w - 2 * M });
  if (!boxes.length) return 45;
  const per = Math.min(4, boxes.length), bw = (w - 2 * M) / per, bh = 24;
  boxes.forEach((b, i) => {
    const x = M + (i % per) * bw, y = 44 + Math.floor(i / per) * bh;
    doc.setDrawColor(215).rect(x, y, bw, bh);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(40).text(b.label, x + 5, y + 7);
    doc.setFont("helvetica", "bold").setFontSize(per > 3 ? 11 : 12).setTextColor(...(b.color ?? [0, 0, 0])).text(b.value, x + 5, y + 14, { maxWidth: bw - 7 });
    if (b.note) doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(90).text(b.note, x + 5, y + 20, { maxWidth: bw - 7 });
  });
  doc.setTextColor(0);
  return 44 + Math.ceil(boxes.length / per) * bh + 8;
}

function table(k: Kit, o: UserOptions) {
  k.autoTable(k.doc, {
    theme: "grid", margin: { left: M, right: M, top: 20, bottom: 18 }, showFoot: "lastPage", rowPageBreak: "avoid", ...o,
    styles: { fontSize: 8.5, cellPadding: 2.6, lineColor: [205, 205, 205], lineWidth: 0.2, textColor: 20, valign: "middle", ...o.styles },
    headStyles: { fillColor: GREY, textColor: 0, fontStyle: "bold", ...o.headStyles },
    footStyles: { fillColor: GREY, textColor: 0, fontStyle: "bold", ...o.footStyles },
  });
}

/** Blue bars and page numbers on every page, then saves. */
function finish(k: Kit, name: string) {
  const { doc, company } = k, w = width(doc), h = height(doc), n = doc.getNumberOfPages();
  const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0;
  doc.setPage(n); doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(140);
  if (y) doc.text(`Report Generated : ${new Date().toLocaleString("en-IN")}`, M, Math.min(y + 6, h - 14));
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setFillColor(...BLUE).rect(0, 0, w, 15, "F").rect(0, h - 11, w, 11, "F");
    doc.setTextColor(255).setFont("helvetica", "bold").setFontSize(11).text(company?.name || "Design Book", M, 9.5);
    doc.setFont("helvetica", "normal").setFontSize(8);
    if (company?.address) doc.text(company.address, w - M, 9.5, { align: "right" });
    if (company?.phone) doc.text(`Help: ${company.phone}`, w - M, h - 4.5, { align: "right" });
    doc.setTextColor(140).text(`Page ${p} of ${n}`, w - M, h - 13.5, { align: "right" });
  }
  doc.save(`${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${today()}.pdf`);
}

const right = (v: string, extra: object = {}) => ({ content: v, styles: { halign: "right" as const, ...extra } });

/** One statement per party, each starting on its own page. */
export async function statementPdf(parties: { name: string; lines: Line[] }[], period: Period) {
  const k = await open();
  parties.forEach((party, n) => {
    if (n) k.doc.addPage();
    const s = statement(party.lines, period);
    const first = period.from || s.rows[0]?.day || today();
    const y = heading(k.doc, `${party.name} Statement`, `(${longDay(first)} - ${longDay(period.to || today())})`, [
      { label: "Opening Balance", value: rs(Math.abs(s.opening)), note: `(on ${longDay(first)})` },
      { label: "Total Debit(-)", value: rs(s.gave) },
      { label: "Total Credit(+)", value: rs(s.got) },
      { label: "Net Balance", value: `Rs. ${drcr(s.closing)}`, color: s.closing < 0 ? RED : GREEN, note: s.closing < 0 ? `(${party.name} will give)` : s.closing > 0 ? `(You will give ${party.name})` : "(Settled)" },
    ]);
    const body: RowInput[] = [[{ content: "Opening Balance", colSpan: 4, styles: { fontStyle: "bold" } }, right(drcr(s.opening))]];
    let month = "", mg = 0, mt = 0;
    const closeMonth = () => { if (month) body.push([{ content: `${month} Total`, colSpan: 2, styles: { fontStyle: "bold" } }, right(amt(mg), { fontStyle: "bold" }), right(amt(mt), { fontStyle: "bold" }), ""]); mg = mt = 0; };
    for (const r of s.rows) {
      const m = monthName(r.day);
      if (m !== month) { closeMonth(); month = m; body.push([{ content: m, colSpan: 5, styles: { fontStyle: "bold", fillColor: GREY } }]); }
      mg += r.gave; mt += r.got;
      body.push([longDay(r.day).slice(0, 6), r.label, right(r.gave ? amt(r.gave) : "", { fillColor: PINK }), right(r.got ? amt(r.got) : "", { fillColor: MINT }), right(drcr(r.bal), { textColor: r.bal < 0 ? RED : GREEN })]);
    }
    closeMonth();
    k.doc.setFontSize(10).setFont("helvetica", "normal").text(`No. of Entries: ${s.rows.length}`, M, y - 2);
    table(k, {
      startY: y, head: [["Date", "Details", right("Debit(-)"), right("Credit(+)"), right("Balance")]], body,
      foot: [["Grand Total", "", right(amt(s.gave)), right(amt(s.got)), right(drcr(s.closing), { textColor: s.closing < 0 ? RED : GREEN })]],
      columnStyles: { 0: { cellWidth: 19 }, 2: { cellWidth: 28 }, 3: { cellWidth: 28 }, 4: { cellWidth: 32 } },
    });
  });
  finish(k, parties.length === 1 ? `${parties[0].name} statement` : "statements");
}

/** "Supplier List Report": who you will get from and who you will give. `balance` plus = you will give. */
export async function partyListPdf(kind: "Supplier" | "Customer", parties: { name: string; details: string; balance: number }[], period: Period) {
  const k = await open();
  const get = parties.reduce((s, p) => s + Math.max(0, -p.balance), 0), give = parties.reduce((s, p) => s + Math.max(0, p.balance), 0), net = give - get;
  const sub = period.from ? `(${kind}s with entries: ${periodText(period)})` : `(As of ${period.to ? longDay(period.to) : `Today - ${longDay(today())}`})`;
  const y = heading(k.doc, `${kind} List Report`, sub, [
    { label: "You'll Get", value: rs(get) }, { label: "You'll Give", value: rs(give) },
    { label: "Net Balance", value: `Rs. ${drcr(net)}`, color: net < 0 ? RED : GREEN },
  ]);
  k.doc.setFontSize(10).setFont("helvetica", "normal").text(`No. of ${kind}s: ${parties.length}`, M, y - 2);
  table(k, {
    startY: y, head: [["Name", "Details", right("You'll Get"), right("You'll Give")]],
    body: parties.map((p) => [p.name, p.details, right(p.balance <= 0 ? amt(-p.balance || 0) : "", { fillColor: PINK }), right(p.balance > 0 ? amt(p.balance) : "", { fillColor: MINT })]),
    foot: [["Grand Total", "", right(amt(get)), right(amt(give))]],
    columnStyles: { 2: { cellWidth: 38 }, 3: { cellWidth: 38 } },
  });
  finish(k, `${kind} list`);
}

/** Any other report table in the same layout. */
export async function gridPdf(o: {
  title: string; subtitle: string; boxes: Box[]; head: string[]; body: RowInput[]; foot?: RowInput[];
  rightCols?: number[]; tint?: Record<number, "in" | "out">; widths?: Record<number, number>; rowHeight?: number; drawCell?: (d: CellHookData, doc: Doc) => void; photo?: { data: string; w: number; h: number };
}) {
  const cols = o.head.length;
  const k = await open(cols > 7);
  const y = heading(k.doc, o.title, o.subtitle, o.boxes);
  if (o.photo) { const s = 18 / Math.max(o.photo.w, o.photo.h); k.doc.addImage(o.photo.data, "JPEG", width(k.doc) - M - o.photo.w * s, 18, o.photo.w * s, o.photo.h * s); }
  table(k, {
    startY: y, head: [o.head], body: o.body, foot: o.foot,
    styles: o.rowHeight ? { minCellHeight: o.rowHeight } : {},
    columnStyles: Object.fromEntries(o.head.map((_, i) => [i, { ...(o.widths?.[i] ? { cellWidth: o.widths[i] } : {}), ...(o.rightCols?.includes(i) ? { halign: "right" as const } : {}) }])),
    didParseCell: (d) => {
      if (d.section !== "body") { if (o.rightCols?.includes(d.column.index)) d.cell.styles.halign = "right"; return; }
      const t = o.tint?.[d.column.index];
      if (t && d.cell.colSpan === 1) d.cell.styles.fillColor = t === "in" ? MINT : PINK;
    },
    didDrawCell: o.drawCell ? (d) => o.drawCell!(d, k.doc) : undefined,
  });
  finish(k, o.title);
}
