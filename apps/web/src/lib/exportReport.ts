// Excel / PDF / print for any table. Heavy libraries load only when a report is downloaded.
// A table may carry one photo per row (`photos`): then the downloads show the picture in the first column.
export interface ReportTable {
  title: string; subtitle?: string; columns: string[]; rows: (string | number)[][];
  moneyCols?: number[]; summary?: [string, string][];
  /** One photo address per row (or undefined). Shown as small pictures in the downloaded file. */
  photos?: (string | undefined)[];
  /** A picture shown beside the title, for a report about one thing (a stock item, a design). */
  headerPhoto?: string;
}
const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
/** "Rs." instead of the rupee sign: the built-in PDF fonts can't draw it. */
export const inr = (n: number) => `Rs. ${nf.format(n)}`;
const cell = (t: ReportTable, v: string | number, i: number) => (typeof v === "number" ? (t.moneyCols?.includes(i) ? inr(v) : nf.format(v)) : v);
const fileName = (t: ReportTable) => `${t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${new Date().toISOString().slice(0, 10)}`;
const hasPhotos = (t: ReportTable) => !!t.photos?.some(Boolean);
const needsImages = (t: ReportTable) => hasPhotos(t) || !!t.headerPhoto;

interface Thumb { data: string; w: number; h: number }
/** Downloads each photo (signed-in, same address as on screen) and shrinks it to a small JPEG that fits in a file. */
export async function loadThumbs(urls: (string | undefined)[], max = 300): Promise<Map<string, Thumb>> {
  const out = new Map<string, Thumb>();
  const unique = [...new Set(urls.filter((u): u is string => !!u))].slice(0, max);
  const one = async (url: string) => {
    try {
      const blob = await (await fetch(url)).blob();
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, 140 / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
      out.set(url, { data: c.toDataURL("image/jpeg", 0.72), w, h });
    } catch { /* a missing picture just leaves its cell empty */ }
  };
  for (let i = 0; i < unique.length; i += 6) await Promise.all(unique.slice(i, i + 6).map(one)); // a few at a time, to be kind to phones
  return out;
}
const save = (blob: Blob, name: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

export async function exportExcel(t: ReportTable) {
  if (needsImages(t)) return exportExcelWithPhotos(t);
  const XLSX = await import("xlsx");
  const aoa: (string | number)[][] = [[t.title], [t.subtitle ?? ""], [], t.columns, ...t.rows, [], ...(t.summary ?? []).map(([k, v]) => [k, v])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = t.columns.map((c, i) => ({ wch: Math.max(c.length, ...t.rows.slice(0, 50).map((r) => String(r[i] ?? "").length)) + 2 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Report");
  XLSX.writeFile(wb, `${fileName(t)}.xlsx`);
}

async function exportExcelWithPhotos(t: ReportTable) {
  const [{ default: ExcelJS }, thumbs] = await Promise.all([import("exceljs"), loadThumbs([...(t.photos ?? []), t.headerPhoto])]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Report");
  ws.addRow([t.title]).font = { bold: true, size: 14 };
  ws.addRow([t.subtitle ?? ""]);
  ws.addRow([]);
  const hp = t.headerPhoto ? thumbs.get(t.headerPhoto) : undefined;
  if (hp) { const id = wb.addImage({ base64: hp.data.split(",")[1], extension: "jpeg" }); const s = 64 / Math.max(hp.w, hp.h); ws.addImage(id, { tl: { col: 1, row: 0.1 }, ext: { width: Math.round(hp.w * s), height: Math.round(hp.h * s) } }); ws.getRow(1).height = 22; ws.getRow(2).height = 22; ws.getRow(3).height = 22; }
  const photoCol = hasPhotos(t);
  const head = ws.addRow([...(photoCol ? ["Photo"] : []), ...t.columns]); head.font = { bold: true };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDEDED" } }; });
  t.rows.forEach((r, i) => {
    const row = ws.addRow([...(photoCol ? [""] : []), ...r.map((v, c) => (typeof v === "number" && t.moneyCols?.includes(c) ? Math.round(v * 100) / 100 : v))]);
    row.height = photoCol ? 50 : 18; row.alignment = { vertical: "middle" };
    const th = t.photos?.[i] ? thumbs.get(t.photos[i]!) : undefined;
    if (th && photoCol) {
      const id = wb.addImage({ base64: th.data.split(",")[1], extension: "jpeg" });
      const s = 56 / Math.max(th.w, th.h);
      ws.addImage(id, { tl: { col: 0.08, row: row.number - 1 + 0.08 }, ext: { width: Math.round(th.w * s), height: Math.round(th.h * s) } });
    }
  });
  const off = photoCol ? 2 : 1;
  (t.moneyCols ?? []).forEach((c) => { ws.getColumn(c + off).numFmt = "#,##0.00"; });
  if (photoCol) ws.getColumn(1).width = 11;
  t.columns.forEach((c, i) => { ws.getColumn(i + off).width = Math.min(40, Math.max(c.length, ...t.rows.slice(0, 50).map((r) => String(r[i] ?? "").length)) + 3); });
  ws.addRow([]);
  for (const [k, v] of t.summary ?? []) { const r = ws.addRow([k, v]); r.font = { bold: true }; }
  save(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${fileName(t)}.xlsx`);
}

export async function exportPdf(t: ReportTable) {
  const photos = hasPhotos(t);
  const [{ jsPDF }, autoTable, thumbs] = await Promise.all([import("jspdf"), import("jspdf-autotable").then((m) => m.default), needsImages(t) ? loadThumbs([...(t.photos ?? []), t.headerPhoto]) : Promise.resolve(new Map<string, Thumb>())]);
  const cols = photos ? ["Photo", ...t.columns] : t.columns, shift = photos ? 1 : 0;
  const doc = new jsPDF({ orientation: cols.length > 6 ? "landscape" : "portrait" });
  doc.setFontSize(16); doc.text(t.title, 14, 16);
  doc.setFontSize(9); doc.setTextColor(110);
  doc.text([t.subtitle ?? "", `Generated ${new Date().toLocaleString("en-IN")}`].filter(Boolean), 14, 22);
  doc.setTextColor(0);
  const hp = t.headerPhoto ? thumbs.get(t.headerPhoto) : undefined;
  if (hp) { const s = 24 / Math.max(hp.w, hp.h), pw = doc.internal.pageSize.getWidth(); doc.addImage(hp.data, "JPEG", pw - 14 - hp.w * s, 8, hp.w * s, hp.h * s); }
  autoTable(doc, {
    startY: 32, head: [cols], body: t.rows.map((r) => [...(photos ? [""] : []), ...r.map((v, i) => cell(t, v, i))]),
    styles: { fontSize: 9, valign: "middle", ...(photos ? { minCellHeight: 16 } : {}) }, headStyles: { fillColor: [20, 20, 20] },
    columnStyles: { ...(photos ? { 0: { cellWidth: 18 } } : {}), ...Object.fromEntries((t.moneyCols ?? []).map((i) => [i + shift, { halign: "right" }])) },
    foot: t.summary?.length ? t.summary.map(([k, v]) => [k, ...Array(Math.max(cols.length - 2, 0)).fill(""), v].slice(0, cols.length)) : undefined,
    footStyles: { fillColor: [240, 240, 240], textColor: 0 },
    didDrawCell: (d) => {
      if (!photos || d.section !== "body" || d.column.index !== 0) return;
      const th = t.photos?.[d.row.index] ? thumbs.get(t.photos[d.row.index]!) : undefined;
      if (!th) return;
      const s = 13 / Math.max(th.w, th.h);
      doc.addImage(th.data, "JPEG", d.cell.x + 2, d.cell.y + 1.5, th.w * s, th.h * s);
    },
  });
  doc.save(`${fileName(t)}.pdf`);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export function printReport(t: ReportTable) {
  const w = window.open("", "_blank");
  if (!w) throw new Error("Allow pop-ups to print the report.");
  const photos = hasPhotos(t);
  const head = `${photos ? "<th>Photo</th>" : ""}${t.columns.map((c) => `<th>${esc(c)}</th>`).join("")}`;
  const body = t.rows.map((r, ri) => `<tr>${photos ? `<td class="p">${t.photos?.[ri] ? `<img src="${esc(t.photos[ri]!)}" alt="">` : ""}</td>` : ""}${r.map((v, i) => `<td class="${typeof v === "number" ? "n" : ""}">${esc(String(cell(t, v, i)))}</td>`).join("")}</tr>`).join("");
  const sum = (t.summary ?? []).map(([k, v]) => `<p><b>${esc(k)}:</b> ${esc(v)}</p>`).join("");
  w.document.write(`<!doctype html><html><head><title>${esc(t.title)}</title><style>body{font:13px system-ui,sans-serif;padding:24px;color:#000}h2{margin:0}p{margin:4px 0}table{border-collapse:collapse;width:100%;margin-top:14px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f1f1f1}td.n{text-align:right}td.p{width:64px;padding:4px}td.p img{width:56px;height:56px;object-fit:cover;border-radius:4px;display:block}img.hp{float:right;width:84px;height:84px;object-fit:cover;border-radius:6px}</style></head><body>${t.headerPhoto ? `<img class="hp" src="${esc(t.headerPhoto)}" alt="">` : ""}<h2>${esc(t.title)}</h2><p>${esc(t.subtitle ?? "")}</p><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${sum}</body></html>`);
  w.document.close();
  // the pictures must finish loading before the print window opens
  const imgs = [...w.document.images];
  Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = () => r(null); })))).then(() => { w.focus(); w.print(); });
}
