// Excel / PDF / print for any table. Heavy libraries load only when a report is downloaded.
export interface ReportTable {
  title: string; subtitle?: string; columns: string[]; rows: (string | number)[][];
  moneyCols?: number[]; summary?: [string, string][];
}
const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
/** "Rs." instead of the rupee sign: the built-in PDF fonts can't draw it. */
export const inr = (n: number) => `Rs. ${nf.format(n)}`;
const cell = (t: ReportTable, v: string | number, i: number) => (typeof v === "number" ? (t.moneyCols?.includes(i) ? inr(v) : nf.format(v)) : v);
const fileName = (t: ReportTable) => `${t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${new Date().toISOString().slice(0, 10)}`;

export async function exportExcel(t: ReportTable) {
  const XLSX = await import("xlsx");
  const aoa: (string | number)[][] = [[t.title], [t.subtitle ?? ""], [], t.columns, ...t.rows, [], ...(t.summary ?? []).map(([k, v]) => [k, v])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = t.columns.map((c, i) => ({ wch: Math.max(c.length, ...t.rows.slice(0, 50).map((r) => String(r[i] ?? "").length)) + 2 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Report");
  XLSX.writeFile(wb, `${fileName(t)}.xlsx`);
}

export async function exportPdf(t: ReportTable) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: t.columns.length > 6 ? "landscape" : "portrait" });
  doc.setFontSize(16); doc.text(t.title, 14, 16);
  doc.setFontSize(9); doc.setTextColor(110);
  doc.text([t.subtitle ?? "", `Generated ${new Date().toLocaleString("en-IN")}`].filter(Boolean), 14, 22);
  doc.setTextColor(0);
  autoTable(doc, {
    startY: 32, head: [t.columns], body: t.rows.map((r) => r.map((v, i) => cell(t, v, i))),
    styles: { fontSize: 9 }, headStyles: { fillColor: [20, 20, 20] },
    columnStyles: Object.fromEntries((t.moneyCols ?? []).map((i) => [i, { halign: "right" }])),
    foot: t.summary?.length ? t.summary.map(([k, v]) => [k, ...Array(Math.max(t.columns.length - 2, 0)).fill(""), v].slice(0, t.columns.length)) : undefined,
    footStyles: { fillColor: [240, 240, 240], textColor: 0 },
  });
  doc.save(`${fileName(t)}.pdf`);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export function printReport(t: ReportTable) {
  const w = window.open("", "_blank");
  if (!w) throw new Error("Allow pop-ups to print the report.");
  const head = t.columns.map((c) => `<th>${esc(c)}</th>`).join("");
  const body = t.rows.map((r) => `<tr>${r.map((v, i) => `<td class="${typeof v === "number" ? "n" : ""}">${esc(String(cell(t, v, i)))}</td>`).join("")}</tr>`).join("");
  const sum = (t.summary ?? []).map(([k, v]) => `<p><b>${esc(k)}:</b> ${esc(v)}</p>`).join("");
  w.document.write(`<!doctype html><html><head><title>${esc(t.title)}</title><style>body{font:13px system-ui,sans-serif;padding:24px;color:#000}h2{margin:0}p{margin:4px 0}table{border-collapse:collapse;width:100%;margin-top:14px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f1f1f1}td.n{text-align:right}</style></head><body><h2>${esc(t.title)}</h2><p>${esc(t.subtitle ?? "")}</p><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${sum}</body></html>`);
  w.document.close(); w.focus(); w.print();
}
