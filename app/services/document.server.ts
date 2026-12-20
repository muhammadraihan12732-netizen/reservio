import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { formatRupiah } from "~/lib/utils/format";

export type Column<T> = { header: string; value: (row: T) => string | number | Date | null | undefined; width?: number };

/** Netralkan CSV/Excel formula injection: sel yang diawali = + - @ diberi prefiks apostrof. */
function safeCell(v: unknown): string | number {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number") return v;
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function toCsv<T>(columns: Column<T>[], rows: T[]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.header)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => esc(safeCell(c.value(r)))).join(","));
  return "﻿" + lines.join("\r\n");
}

export async function toXlsx<T>(sheetName: string, columns: Column<T>[], rows: T[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Reservio";
  const ws = wb.addWorksheet(sheetName.slice(0, 31));
  ws.columns = columns.map((c) => ({ header: c.header, key: c.header, width: c.width ?? 18 }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF6D28D9" } };
  for (const r of rows) ws.addRow(columns.map((c) => safeCell(c.value(r))));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

export async function toPdfTable<T>(title: string, subtitle: string, columns: Column<T>[], rows: T[]): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 36, size: "A4", layout: "landscape" });
  doc.fontSize(18).fillColor("#4c1d95").text(title);
  doc.fontSize(9).fillColor("#6b7280").text(subtitle).moveDown(0.8);

  const usable = doc.page.width - 72;
  const colW = usable / columns.length;
  const drawRow = (cells: string[], header = false) => {
    const y = doc.y;
    if (y > doc.page.height - 60) doc.addPage();
    const top = doc.y;
    if (header) doc.rect(36, top - 2, usable, 16).fill("#6d28d9");
    doc.fillColor(header ? "#ffffff" : "#111827").fontSize(8);
    cells.forEach((c, i) => doc.text(c, 36 + i * colW + 3, top + 1, { width: colW - 6, height: 12, ellipsis: true, lineBreak: false }));
    doc.y = top + 16;
    doc.x = 36;
  };
  drawRow(columns.map((c) => c.header), true);
  for (const r of rows) drawRow(columns.map((c) => String(safeCell(c.value(r)))));
  if (rows.length === 0) doc.fillColor("#6b7280").text("Tidak ada data pada periode ini.");
  return collect(doc);
}

export type InvoiceData = {
  number: string;
  issuedAt: string;
  status: string;
  businessName: string;
  customerName: string;
  customerEmail?: string | null;
  bookingReference?: string | null;
  scheduleText?: string | null;
  lines: { description: string; quantity: number; unitPrice: number }[];
  discount: number;
  total: number;
  paid: number;
  refunded: number;
};

export async function invoicePdf(d: InvoiceData): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  doc.fontSize(24).fillColor("#6d28d9").text("INVOICE", { align: "right" });
  doc.fontSize(10).fillColor("#374151").text(d.number, { align: "right" });
  doc.moveDown();
  doc.fontSize(14).fillColor("#111827").text(d.businessName);
  doc.fontSize(9).fillColor("#6b7280").text(`Diterbitkan: ${d.issuedAt}   •   Status: ${d.status}`);
  doc.moveDown();
  doc.fontSize(10).fillColor("#111827").text("Ditagihkan kepada", { underline: true });
  doc.fontSize(10).fillColor("#374151").text(d.customerName);
  if (d.customerEmail) doc.text(d.customerEmail);
  if (d.bookingReference) doc.text(`Referensi booking: ${d.bookingReference}`);
  if (d.scheduleText) doc.text(`Jadwal: ${d.scheduleText}`);
  doc.moveDown();

  const left = 48;
  const right = doc.page.width - 48;
  let y = doc.y;
  doc.rect(left, y, right - left, 20).fill("#6d28d9");
  doc.fillColor("#fff").fontSize(9);
  doc.text("Deskripsi", left + 6, y + 6);
  doc.text("Qty", left + 300, y + 6, { width: 40, align: "right" });
  doc.text("Harga", left + 340, y + 6, { width: 70, align: "right" });
  doc.text("Jumlah", left + 410, y + 6, { width: right - left - 416, align: "right" });
  y += 26;
  doc.fillColor("#111827");
  for (const l of d.lines) {
    doc.text(l.description, left + 6, y, { width: 290 });
    doc.text(String(l.quantity), left + 300, y, { width: 40, align: "right" });
    doc.text(formatRupiah(l.unitPrice), left + 340, y, { width: 70, align: "right" });
    doc.text(formatRupiah(l.unitPrice * l.quantity), left + 410, y, { width: right - left - 416, align: "right" });
    y += 20;
  }
  y += 8;
  const row = (label: string, value: string, bold = false) => {
    doc.fontSize(bold ? 11 : 9).fillColor(bold ? "#6d28d9" : "#374151");
    doc.text(label, left + 260, y, { width: 150, align: "right" });
    doc.text(value, left + 410, y, { width: right - left - 416, align: "right" });
    y += bold ? 20 : 15;
  };
  if (d.discount > 0) row("Diskon", `- ${formatRupiah(d.discount)}`);
  row("Total", formatRupiah(d.total), true);
  row("Sudah dibayar", formatRupiah(d.paid));
  if (d.refunded > 0) row("Direfund", formatRupiah(d.refunded));
  row("Sisa tagihan", formatRupiah(Math.max(0, d.total - d.paid + d.refunded)));
  doc.fontSize(8).fillColor("#9ca3af").text("Dokumen ini dibuat otomatis oleh Reservio.", left, doc.page.height - 70, { align: "center", width: right - left });
  return collect(doc);
}
