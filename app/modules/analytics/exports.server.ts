import { db } from "~/lib/db.server";
import { formatDateTime, formatShortDate } from "~/lib/utils/format";
import { BOOKING_STATUS, PAYMENT_STATUS } from "~/lib/constants/enums";
import { getBusinessAnalytics, type Range } from "./analytics.server";
import type { Column } from "~/services/document.server";

export type Cell = string | number | Date | null;
export type Row = Cell[];
export type Dataset = { title: string; sheet: string; headers: string[]; rows: Row[] };

export const EXPORT_TYPES = ["bookings", "payments", "customers", "revenue", "services", "staff"] as const;
export type ExportType = (typeof EXPORT_TYPES)[number];

export function datasetColumns(ds: Dataset): Column<Row>[] {
  return ds.headers.map((header, i) => ({ header, width: Math.max(14, header.length + 4), value: (r: Row) => r[i] }));
}

const MAX_ROWS = 20_000;

export async function buildDataset(type: ExportType, businessId: string, tz: string, range: Range): Promise<Dataset> {
  const subtitle = `${formatShortDate(range.from, tz)} – ${formatShortDate(range.to, tz)}`;
  switch (type) {
    case "bookings": {
      const list = await db.booking.findMany({
        where: { businessId, startsAt: { gte: range.from, lte: range.to } },
        orderBy: { startsAt: "asc" }, take: MAX_ROWS,
        include: { customer: { select: { name: true, email: true, phone: true } }, items: { select: { name: true } }, branch: { select: { name: true } }, staff: { select: { user: { select: { profile: { select: { fullName: true } } } } } } },
      });
      return {
        title: `Laporan Booking ${subtitle}`, sheet: "Booking",
        headers: ["Referensi", "Jadwal", "Pelanggan", "Email", "Telepon", "Layanan", "Cabang", "Staf", "Jumlah orang", "Status", "Pembayaran", "Total (Rp)", "Dibayar (Rp)", "Direfund (Rp)"],
        rows: list.map((b) => [b.reference, formatDateTime(b.startsAt, b.timezone), b.customer.name, b.customer.email, b.customer.phone, b.items.map((i) => i.name).join(", "), b.branch.name, b.staff?.user.profile?.fullName ?? "-", b.partySize, BOOKING_STATUS[b.status]?.label ?? b.status, PAYMENT_STATUS[b.paymentStatus]?.label ?? b.paymentStatus, b.totalAmount, b.paidAmount, b.refundedAmount]),
      };
    }
    case "payments": {
      const list = await db.payment.findMany({
        where: { businessId, type: { not: "SUBSCRIPTION" }, createdAt: { gte: range.from, lte: range.to } },
        orderBy: { createdAt: "asc" }, take: MAX_ROWS,
        include: { booking: { select: { reference: true, customer: { select: { name: true } } } }, refunds: { where: { status: "PROCESSED" }, select: { amount: true } } },
      });
      return {
        title: `Laporan Transaksi ${subtitle}`, sheet: "Transaksi",
        headers: ["Order ID", "Tanggal", "Booking", "Pelanggan", "Tipe", "Metode", "Provider", "Status", "Jumlah (Rp)", "Refund (Rp)"],
        rows: list.map((p) => [p.providerOrderId, formatDateTime(p.createdAt, tz), p.booking?.reference ?? "-", p.booking?.customer.name ?? "-", p.type, p.method ?? "-", p.provider, p.status, p.amount, p.refunds.reduce((a, r) => a + r.amount, 0)]),
      };
    }
    case "customers": {
      const list = await db.customer.findMany({ where: { businessId, deletedAt: null }, orderBy: { totalSpent: "desc" }, take: MAX_ROWS });
      return {
        title: "Data Pelanggan", sheet: "Pelanggan",
        headers: ["Nama", "Email", "Telepon", "Tag", "Total booking", "Selesai", "Batal", "Tidak hadir", "Total belanja (Rp)", "Poin", "Blacklist", "Booking terakhir"],
        rows: list.map((c) => [c.name, c.email, c.phone, c.tags.join(", "), c.totalBookings, c.completedBookings, c.cancelledBookings, c.noShowCount, c.totalSpent, c.loyaltyPoints, c.isBlacklisted ? "Ya" : "Tidak", c.lastBookingAt ? formatShortDate(c.lastBookingAt, tz) : "-"]),
      };
    }
    case "revenue": {
      const a = await getBusinessAnalytics(businessId, tz, range);
      return {
        title: `Laporan Pendapatan ${subtitle}`, sheet: "Pendapatan",
        headers: ["Tanggal", "Pendapatan bersih (Rp)"],
        rows: [...a.revenueSeries.map((d): Row => [d.date, d.revenue]), ["TOTAL", a.summary.revenueNet]],
      };
    }
    case "services": {
      const a = await getBusinessAnalytics(businessId, tz, range);
      return { title: `Layanan Terpopuler ${subtitle}`, sheet: "Layanan", headers: ["Layanan", "Jumlah booking", "Nilai (Rp)"], rows: a.popularServices.map((s): Row => [s.name, s.bookings, s.revenue]) };
    }
    case "staff": {
      const a = await getBusinessAnalytics(businessId, tz, range);
      return { title: `Kinerja Staf ${subtitle}`, sheet: "Staf", headers: ["Staf", "Booking", "Selesai", "Tidak hadir", "Pendapatan (Rp)", "Rating"], rows: a.staff.map((s): Row => [s.name, s.bookings, s.completed, s.noShow, s.revenue, s.rating ?? "-"]) };
    }
  }
}
