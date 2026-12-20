/**
 * Booking engine. Seluruh perubahan state booking terjadi di sini.
 *
 * Perlindungan double-booking berlapis:
 *  1) Advisory lock per (bisnis, hari lokal) → pembuatan/reschedule pada hari yang sama diserialkan.
 *  2) Validasi ulang ketersediaan (computeAvailability/resolveSlot) di dalam transaksi SETELAH lock.
 *  3) Exclusion constraint PostgreSQL `bookings_no_staff_overlap` sebagai jaring pengaman terakhir.
 * Harga, durasi, dan ketersediaan SELALU dihitung server — input klien hanya berupa id + waktu mulai.
 */
import { DateTime } from "luxon";
import { db, transaction, isUniqueViolation, Prisma, type Db } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { generateReference, randomToken } from "~/lib/utils/crypto.server";
import { dateInZone, HOUR, MIN } from "~/lib/utils/time";
import { formatDateTime, formatRupiah } from "~/lib/utils/format";
import { resolveSlot } from "~/modules/availability/availability.server";
import { assertWithinLimit, PlanLimitError } from "~/modules/subscriptions/subscriptions.server";
import { bumpCustomer, upsertCustomer } from "~/modules/customers/customers.server";
import { parseRefundTiers } from "~/modules/businesses/businesses.server";
import { queueRefunds, processRefund } from "~/modules/payments/refunds.server";
import { notify } from "~/services/notification.server";
import type { TemplateKey } from "~/modules/notifications/templates";
import {
  canTransition, derivePaymentStatus, loyaltyPoints, quote, refundAmount, refundPercentFor,
  type BookingStatus, type CouponRule, type Quote,
} from "./bookings.rules";

export class BookingError extends Error {
  constructor(message: string, public code: "GENERIC" | "SLOT_TAKEN" | "FORBIDDEN" | "NOT_FOUND" | "STATE" = "GENERIC") {
    super(message);
    this.name = "BookingError";
  }
}
export class SlotTakenError extends BookingError {
  constructor(message = "Maaf, slot waktu tersebut baru saja diambil. Silakan pilih waktu lain.") {
    super(message, "SLOT_TAKEN");
  }
}

// ───────────────────────── Helper transaksi ─────────────────────────

async function lockKeys(tx: Prisma.TransactionClient, keys: string[]) {
  for (const k of [...new Set(keys)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${k}, 0))`;
  }
}

async function lockBooking(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${id}::uuid FOR UPDATE`;
}

function isExclusionViolation(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  const meta = (e as { meta?: { code?: string; message?: string } })?.meta;
  return msg.includes("bookings_no_staff_overlap") || msg.includes("23P01") || meta?.code === "23P01" || (meta?.message ?? "").includes("bookings_no_staff_overlap");
}

async function addHistory(tx: Db, bookingId: string, from: BookingStatus | null, to: BookingStatus, actorId?: string | null, note?: string) {
  await tx.bookingStatusHistory.create({ data: { bookingId, fromStatus: from, toStatus: to, actorId: actorId ?? null, note } });
}

/** Transisi status atomik. Gagal bila status sudah berubah oleh proses lain. */
async function transition(
  tx: Db,
  id: string,
  from: BookingStatus[],
  to: BookingStatus,
  data: Prisma.BookingUpdateManyMutationInput,
  actorId?: string | null,
  note?: string,
) {
  for (const f of from) if (!canTransition(f, to)) throw new Error(`Transisi tidak valid: ${f} → ${to}`);
  const cur = await tx.booking.findUnique({ where: { id }, select: { status: true } });
  const res = await tx.booking.updateMany({ where: { id, status: { in: from } }, data: { ...data, status: to } });
  if (res.count === 0) throw new BookingError("Status booking sudah berubah. Muat ulang halaman.", "STATE");
  await addHistory(tx, id, (cur?.status as BookingStatus) ?? null, to, actorId, note);
}

async function releaseCoupon(tx: Db, bookingId: string) {
  const red = await tx.couponRedemption.findUnique({ where: { bookingId } });
  if (!red) return;
  await tx.couponRedemption.delete({ where: { id: red.id } });
  await tx.coupon.updateMany({ where: { id: red.couponId, redeemedCount: { gt: 0 } }, data: { redeemedCount: { decrement: 1 } } });
}

/** Menandai satu booking PENDING sebagai EXPIRED & melepas slot/kupon. Mengembalikan true bila benar-benar berubah. */
export async function expireBookingTx(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
  const b = await tx.booking.findUnique({ where: { id }, select: { status: true, customerId: true, paidAmount: true } });
  if (!b || b.status !== "PENDING") return false;
  const res = await tx.booking.updateMany({ where: { id, status: "PENDING" }, data: { status: "EXPIRED" } });
  if (res.count === 0) return false;
  await addHistory(tx, id, "PENDING", "EXPIRED", null, "Pembayaran tidak diselesaikan tepat waktu");
  if (b.paidAmount === 0) await releaseCoupon(tx, id);
  await bumpCustomer(tx, b.customerId, { total: -1 });
  return true;
}

async function expireStaleOverlapping(tx: Prisma.TransactionClient, businessId: string, from: Date, to: Date) {
  const stale = await tx.booking.findMany({
    where: { businessId, status: "PENDING", expiresAt: { lt: new Date() }, startsAt: { lt: to }, blockEndsAt: { gt: from } },
    select: { id: true },
    take: 50,
  });
  for (const s of stale) await expireBookingTx(tx, s.id);
}

/** Dipanggil oleh payments saat pembayaran terverifikasi. */
export async function confirmBookingTx(tx: Prisma.TransactionClient, id: string, actorId?: string | null, note?: string): Promise<boolean> {
  const b = await tx.booking.findUnique({ where: { id }, select: { status: true } });
  if (!b || b.status !== "PENDING") return false;
  await transition(tx, id, ["PENDING"], "CONFIRMED", { expiresAt: null }, actorId, note);
  return true;
}

// ───────────────────────── Notifikasi ─────────────────────────

const bookingInclude = {
  customer: true,
  business: { select: { id: true, name: true, timezone: true, slug: true } },
  items: true,
  staff: { select: { userId: true } },
} satisfies Prisma.BookingInclude;

export async function sendBookingNotification(
  bookingId: string,
  key: TemplateKey,
  extra: Record<string, string | number> = {},
  opts: { toBusiness?: boolean; toCustomer?: boolean } = { toCustomer: true },
) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: bookingInclude });
  if (!b) return;
  const tz = b.business.timezone;
  const vars: Record<string, string | number> = {
    service: b.items.map((i) => i.name).join(", "),
    business: b.business.name,
    datetime: formatDateTime(b.startsAt, tz),
    reference: b.reference,
    amount: formatRupiah(b.requiredPayment),
    customer: b.customer.name,
    expires: b.expiresAt ? formatDateTime(b.expiresAt, tz) : "-",
    paymentNote: b.requiredPayment > 0 ? `Selesaikan pembayaran ${formatRupiah(b.requiredPayment)} sebelum ${b.expiresAt ? formatDateTime(b.expiresAt, tz) : "jadwal"}.` : "Bayar di tempat.",
    refundNote: "",
    ...extra,
  };

  if (opts.toCustomer !== false) {
    await notify({
      templateKey: key,
      userId: b.customer.userId,
      to: b.customer.userId ? undefined : { email: b.customer.email ?? undefined, phone: b.customer.phone ?? undefined },
      businessId: b.businessId,
      channels: b.customer.userId ? ["IN_APP", "EMAIL", "WHATSAPP"] : ["EMAIL", "WHATSAPP"],
      link: b.customer.userId ? `/account/bookings/${b.id}` : undefined,
      vars,
    });
  }
  if (opts.toBusiness) {
    const members = await db.userBusinessMembership.findMany({
      where: { businessId: b.businessId, isActive: true, role: { permissions: { some: { permission: { key: "booking:manage" } } } } },
      select: { userId: true },
    });
    const ids = new Set(members.map((m) => m.userId));
    if (b.staff?.userId) ids.add(b.staff.userId);
    ids.delete(b.customer.userId ?? "");
    await Promise.all(
      [...ids].map((userId) =>
        notify({ templateKey: key, userId, businessId: b.businessId, channels: ["IN_APP"], link: `/business/bookings/${b.id}`, vars }),
      ),
    );
  }
}

// ───────────────────────── Pembuatan booking ─────────────────────────

export type CreateBookingInput = {
  businessId: string;
  branchId: string;
  serviceId: string;
  staffId?: string | null;
  startsAt: Date;
  partySize: number;
  couponCode?: string;
  notes?: string;
};

type Actor =
  | { kind: "customer"; user: { id: string; fullName: string; email: string; phone: string | null } }
  | { kind: "business"; actorId: string; customer: { customerId?: string; name: string; email?: string; phone?: string }; confirmNow: boolean };

async function applyCoupon(
  tx: Prisma.TransactionClient,
  businessId: string,
  code: string,
  userId: string | null,
  subtotal: number,
): Promise<{ couponId: string; rule: CouponRule }> {
  const coupon = await tx.coupon.findFirst({ where: { businessId, code: code.trim().toUpperCase(), isActive: true } });
  const now = new Date();
  if (!coupon) throw new BookingError("Kode kupon tidak valid.");
  if (coupon.validFrom && coupon.validFrom > now) throw new BookingError("Kupon belum berlaku.");
  if (coupon.validUntil && coupon.validUntil < now) throw new BookingError("Kupon sudah kedaluwarsa.");
  if (subtotal < coupon.minAmount) throw new BookingError(`Kupon berlaku untuk pembelian minimal ${formatRupiah(coupon.minAmount)}.`);
  if (userId) {
    const used = await tx.couponRedemption.count({ where: { couponId: coupon.id, userId } });
    if (used >= coupon.perUserLimit) throw new BookingError("Anda sudah mencapai batas pemakaian kupon ini.");
  }
  const claimed =
    coupon.maxRedemptions !== null
      ? await tx.coupon.updateMany({ where: { id: coupon.id, redeemedCount: { lt: coupon.maxRedemptions } }, data: { redeemedCount: { increment: 1 } } })
      : await tx.coupon.updateMany({ where: { id: coupon.id }, data: { redeemedCount: { increment: 1 } } });
  if (claimed.count === 0) throw new BookingError("Kuota kupon sudah habis.");
  return { couponId: coupon.id, rule: { type: coupon.type, value: coupon.value, maxDiscount: coupon.maxDiscount, minAmount: coupon.minAmount } };
}

/** Pratinjau harga (server-side) untuk halaman checkout. Tidak menyimpan apa pun. */
export async function previewQuote(businessId: string, serviceId: string, partySize: number, couponCode?: string): Promise<{ quote: Quote; couponError?: string; couponCode?: string }> {
  const service = await db.service.findFirst({ where: { id: serviceId, businessId, isActive: true, deletedAt: null } });
  if (!service) throw new BookingError("Layanan tidak ditemukan.", "NOT_FOUND");
  let rule: CouponRule | null = null;
  let couponError: string | undefined;
  if (couponCode?.trim()) {
    const c = await db.coupon.findFirst({ where: { businessId, code: couponCode.trim().toUpperCase(), isActive: true } });
    const now = new Date();
    const sub = (service.discountPrice ?? service.price) * partySize;
    if (!c) couponError = "Kode kupon tidak valid.";
    else if ((c.validFrom && c.validFrom > now) || (c.validUntil && c.validUntil < now)) couponError = "Kupon tidak berlaku saat ini.";
    else if (sub < c.minAmount) couponError = `Minimal pembelian ${formatRupiah(c.minAmount)}.`;
    else if (c.maxRedemptions !== null && c.redeemedCount >= c.maxRedemptions) couponError = "Kuota kupon habis.";
    else rule = { type: c.type, value: c.value, maxDiscount: c.maxDiscount, minAmount: c.minAmount };
  }
  return { quote: quote(service, partySize, rule), couponError, couponCode: rule ? couponCode?.trim().toUpperCase() : undefined };
}

async function createBookingCore(input: CreateBookingInput, actor: Actor) {
  const business = await db.business.findFirst({ where: { id: input.businessId, status: "ACTIVE", deletedAt: null }, include: { settings: true } });
  if (!business) throw new BookingError("Bisnis tidak ditemukan atau tidak aktif.", "NOT_FOUND");
  const settings = business.settings ?? (await db.businessSetting.create({ data: { businessId: business.id } }));
  const service = await db.service.findFirst({ where: { id: input.serviceId, businessId: business.id, isActive: true, deletedAt: null } });
  if (!service) throw new BookingError("Layanan tidak ditemukan.", "NOT_FOUND");
  if (input.partySize < 1 || input.partySize > service.maxPartySize) throw new BookingError(`Jumlah orang harus 1–${service.maxPartySize}.`);
  if (input.startsAt.getTime() < Date.now() - MIN) throw new BookingError("Waktu booking sudah lewat.");

  try {
    await assertWithinLimit(business.id, "bookingsPerMonth");
  } catch (e) {
    if (e instanceof PlanLimitError) throw new BookingError("Bisnis ini sedang tidak menerima booking baru. Silakan hubungi bisnis terkait.");
    throw e;
  }

  const branch = await db.businessBranch.findFirst({ where: { id: input.branchId, businessId: business.id, deletedAt: null, isActive: true }, select: { timezone: true } });
  if (!branch) throw new BookingError("Cabang tidak ditemukan.", "NOT_FOUND");
  const lockDate = dateInZone(input.startsAt, branch.timezone);
  const isOnline = actor.kind === "customer";

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const created = await transaction(async (tx) => {
        const keys = [`slotday:${business.id}:${lockDate}`];
        if (actor.kind === "customer" && input.couponCode) keys.push(`coupon:${business.id}:${actor.user.id}`);
        await lockKeys(tx, keys);

        // Pelanggan
        const customer =
          actor.kind === "customer"
            ? await upsertCustomer(tx, business.id, { userId: actor.user.id, name: actor.user.fullName, email: actor.user.email, phone: actor.user.phone })
            : actor.customer.customerId
              ? await tx.customer.findFirst({ where: { id: actor.customer.customerId, businessId: business.id, deletedAt: null } })
              : await upsertCustomer(tx, business.id, { name: actor.customer.name, email: actor.customer.email, phone: actor.customer.phone });
        if (!customer) throw new BookingError("Pelanggan tidak ditemukan.", "NOT_FOUND");
        if (isOnline) {
          if (customer.isBlacklisted) throw new BookingError("Akun Anda tidak dapat membuat booking di bisnis ini.", "FORBIDDEN");
          const pendingCount = await tx.booking.count({ where: { businessId: business.id, customerId: customer.id, status: "PENDING", expiresAt: { gt: new Date() } } });
          if (pendingCount >= 3) throw new BookingError("Anda memiliki 3 booking yang belum dibayar. Selesaikan atau batalkan terlebih dahulu.");
        }

        const end = input.startsAt.getTime() + service.durationMin * MIN;
        await expireStaleOverlapping(tx, business.id, input.startsAt, new Date(end + service.bufferMin * MIN));

        const resolved = await resolveSlot(tx, {
          businessId: business.id, branchId: input.branchId, serviceId: service.id, staffId: input.staffId ?? null,
          partySize: input.partySize, startsAt: input.startsAt, ignoreLeadTime: !isOnline,
        });
        if (!resolved) throw new SlotTakenError();
        const { slot, timezone } = resolved;

        // Harga — dihitung ulang di server
        const sub = (service.discountPrice ?? service.price) * input.partySize;
        let couponId: string | null = null;
        let rule: CouponRule | null = null;
        if (input.couponCode?.trim()) {
          const applied = await applyCoupon(tx, business.id, input.couponCode, actor.kind === "customer" ? actor.user.id : null, sub);
          couponId = applied.couponId;
          rule = applied.rule;
        }
        const q = quote(service, input.partySize, rule);

        const needsPayment = isOnline && q.requiredNow > 0;
        const confirmedNow = !needsPayment && (actor.kind === "business" ? actor.confirmNow : settings.autoConfirm);
        const expiresAt = confirmedNow ? null : needsPayment ? new Date(Date.now() + settings.bookingExpiryMin * MIN) : input.startsAt;
        const status: BookingStatus = confirmedNow ? "CONFIRMED" : "PENDING";
        const group = service.capacity > 1;

        const booking = await tx.booking.create({
          data: {
            reference: generateReference(),
            qrToken: randomToken(18),
            businessId: business.id,
            branchId: input.branchId,
            customerId: customer.id,
            userId: customer.userId,
            staffId: slot.staffId,
            source: isOnline ? "ONLINE" : "MANUAL",
            status,
            paymentStatus: q.total === 0 ? "NOT_REQUIRED" : "UNPAID",
            startsAt: new Date(slot.startMs),
            endsAt: new Date(slot.endMs),
            bufferMin: service.bufferMin,
            blockEndsAt: new Date(slot.blockEndMs),
            partySize: input.partySize,
            exclusive: !group,
            subtotalAmount: q.subtotal,
            discountAmount: q.discount,
            totalAmount: q.total,
            requiredPayment: isOnline ? q.requiredNow : 0,
            couponId,
            notes: input.notes,
            expiresAt,
            timezone,
            items: { create: { serviceId: service.id, name: service.name, unitPrice: q.unitPrice, quantity: input.partySize, durationMin: service.durationMin } },
            ...(slot.resourceId ? { resources: { create: { resourceId: slot.resourceId, units: input.partySize, startsAt: new Date(slot.startMs), endsAt: new Date(slot.blockEndMs) } } } : {}),
            history: { create: { fromStatus: null, toStatus: status, actorId: actor.kind === "customer" ? actor.user.id : actor.actorId, note: isOnline ? "Dibuat oleh pelanggan" : "Dibuat oleh bisnis" } },
          },
        });
        if (couponId) await tx.couponRedemption.create({ data: { couponId, bookingId: booking.id, userId: customer.userId, amount: booking.discountAmount } });
        await bumpCustomer(tx, customer.id, { total: 1, lastBookingAt: new Date() });
        return { booking, confirmedNow, needsPayment };
      });

      await audit({ actorId: actor.kind === "customer" ? actor.user.id : actor.actorId, businessId: business.id, action: "booking.create", entity: "booking", entityId: created.booking.id, metadata: { source: created.booking.source } });
      if (created.confirmedNow) await sendBookingNotification(created.booking.id, "booking_confirmed", {}, { toCustomer: true });
      else await sendBookingNotification(created.booking.id, "booking_created");
      await sendBookingNotification(created.booking.id, "new_booking_business", {}, { toBusiness: true, toCustomer: false });
      return created.booking;
    } catch (e) {
      if (isExclusionViolation(e)) throw new SlotTakenError();
      if (isUniqueViolation(e) && attempt < 3) continue; // tabrakan reference/qrToken: ulangi
      throw e;
    }
  }
  throw new BookingError("Gagal membuat booking. Silakan coba lagi.");
}

export function createOnlineBooking(input: CreateBookingInput, user: { id: string; fullName: string; email: string; phone: string | null }) {
  return createBookingCore(input, { kind: "customer", user });
}

export function createManualBooking(
  input: CreateBookingInput,
  by: { actorId: string; customer: { customerId?: string; name: string; email?: string; phone?: string }; confirmNow?: boolean },
) {
  return createBookingCore(input, { kind: "business", actorId: by.actorId, customer: by.customer, confirmNow: by.confirmNow ?? true });
}

// ───────────────────────── Pembatalan ─────────────────────────

export type CancelActor =
  | { kind: "customer"; userId: string }
  | { kind: "business"; actorId: string; businessId: string; refundPercent?: number };

export async function cancelBooking(bookingId: string, actor: CancelActor, reason?: string) {
  const where: Prisma.BookingWhereInput = actor.kind === "customer" ? { id: bookingId, userId: actor.userId } : { id: bookingId, businessId: actor.businessId };
  const pre = await db.booking.findFirst({ where, select: { id: true } });
  if (!pre) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");

  const out = await transaction(async (tx) => {
    await lockBooking(tx, bookingId);
    const b = await tx.booking.findFirst({ where, include: { business: { include: { settings: true } } } });
    if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
    if (b.status !== "PENDING" && b.status !== "CONFIRMED") throw new BookingError("Booking dengan status ini tidak dapat dibatalkan.", "STATE");

    const settings = b.business.settings;
    const hoursUntil = (b.startsAt.getTime() - Date.now()) / HOUR;
    let percent = 100;
    if (actor.kind === "customer") {
      const window = settings?.cancellationWindowHours ?? 2;
      if (b.status === "CONFIRMED" && hoursUntil < window) {
        throw new BookingError(`Pembatalan hanya dapat dilakukan minimal ${window} jam sebelum jadwal. Hubungi ${b.business.name} untuk bantuan.`, "FORBIDDEN");
      }
      percent = refundPercentFor(parseRefundTiers(settings?.refundTiers ?? []), hoursUntil);
    } else {
      percent = actor.refundPercent ?? 100;
    }

    const agg = await tx.refund.aggregate({ where: { bookingId, status: { in: ["PENDING", "PROCESSED"] } }, _sum: { amount: true } });
    const available = b.paidAmount - (agg._sum.amount ?? 0);
    const amount = refundAmount(available, percent);
    const refundIds = await queueRefunds(tx, bookingId, amount, actor.kind === "customer" ? "Dibatalkan oleh pelanggan" : `Dibatalkan oleh bisnis${reason ? `: ${reason}` : ""}`, actor.kind === "business" ? actor.actorId : actor.userId);

    await transition(tx, bookingId, ["PENDING", "CONFIRMED"], "CANCELLED", {
      cancelledAt: new Date(), cancelReason: reason ?? null, cancelledBy: actor.kind === "customer" ? actor.userId : actor.actorId, expiresAt: null,
    }, actor.kind === "customer" ? actor.userId : actor.actorId, reason);
    if (b.paidAmount === 0) await releaseCoupon(tx, bookingId);
    await bumpCustomer(tx, b.customerId, { cancelled: 1 });
    return { refundIds, amount, percent, paid: b.paidAmount };
  });

  await audit({ actorId: actor.kind === "customer" ? actor.userId : actor.actorId, businessId: actor.kind === "business" ? actor.businessId : undefined, action: "booking.cancel", entity: "booking", entityId: bookingId, metadata: { refund: out.amount, percent: out.percent } });
  for (const id of out.refundIds) await processRefund(id);
  const refundNote = out.paid > 0 ? (out.amount > 0 ? `Refund ${formatRupiah(out.amount)} (${out.percent}%) sedang diproses.` : "Sesuai kebijakan pembatalan, tidak ada refund.") : "";
  await sendBookingNotification(bookingId, "booking_cancelled", { refundNote });
  if (actor.kind === "customer") await sendBookingNotification(bookingId, "booking_cancelled", { refundNote }, { toBusiness: true, toCustomer: false });
  return out;
}

// ───────────────────────── Reschedule ─────────────────────────

export type RescheduleActor = { kind: "customer"; userId: string } | { kind: "business"; actorId: string; businessId: string };

export async function rescheduleBooking(bookingId: string, actor: RescheduleActor, newStartsAt: Date, staffId?: string | null) {
  const where: Prisma.BookingWhereInput = actor.kind === "customer" ? { id: bookingId, userId: actor.userId } : { id: bookingId, businessId: actor.businessId };
  const pre = await db.booking.findFirst({ where, include: { business: { include: { settings: true } }, branch: { select: { timezone: true } }, items: true } });
  if (!pre) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
  const lockDate = dateInZone(newStartsAt, pre.branch.timezone);

  {
    try {
      await transaction(async (tx) => {
        await lockKeys(tx, [`slotday:${pre.businessId}:${lockDate}`]);
        await lockBooking(tx, bookingId);
        const b = await tx.booking.findFirst({ where, include: { business: { include: { settings: true } }, items: true } });
        if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
        if (b.status !== "PENDING" && b.status !== "CONFIRMED") throw new BookingError("Booking dengan status ini tidak dapat dijadwal ulang.", "STATE");
        const settings = b.business.settings;
        if (actor.kind === "customer") {
          const win = settings?.rescheduleWindowHours ?? 6;
          if ((b.startsAt.getTime() - Date.now()) / HOUR < win) throw new BookingError(`Jadwal ulang hanya dapat dilakukan minimal ${win} jam sebelum jadwal.`, "FORBIDDEN");
          if (b.rescheduleCount >= (settings?.maxReschedules ?? 2)) throw new BookingError("Batas jadwal ulang untuk booking ini sudah tercapai.", "FORBIDDEN");
        }
        if (newStartsAt.getTime() === b.startsAt.getTime() && (staffId ?? b.staffId) === b.staffId) throw new BookingError("Pilih waktu yang berbeda dari jadwal saat ini.");

        const item = b.items[0];
        if (!item) throw new BookingError("Data layanan booking tidak lengkap.");
        const end = newStartsAt.getTime() + item.durationMin * MIN;
        await expireStaleOverlapping(tx, b.businessId, newStartsAt, new Date(end + b.bufferMin * MIN));

        const resolved = await resolveSlot(tx, {
          businessId: b.businessId, branchId: b.branchId, serviceId: item.serviceId, staffId: staffId === undefined ? b.staffId : staffId,
          partySize: b.partySize, startsAt: newStartsAt, excludeBookingId: b.id, ignoreLeadTime: actor.kind === "business",
        });
        if (!resolved) throw new SlotTakenError();
        const { slot } = resolved;

        await tx.booking.update({
          where: { id: b.id },
          data: {
            startsAt: new Date(slot.startMs), endsAt: new Date(slot.endMs), blockEndsAt: new Date(slot.blockEndMs), staffId: slot.staffId,
            rescheduleCount: { increment: actor.kind === "customer" ? 1 : 0 }, reminderSentAt: null,
          },
        });
        await tx.bookingResource.deleteMany({ where: { bookingId: b.id } });
        if (slot.resourceId) {
          await tx.bookingResource.create({ data: { bookingId: b.id, resourceId: slot.resourceId, units: b.partySize, startsAt: new Date(slot.startMs), endsAt: new Date(slot.blockEndMs) } });
        }
        await addHistory(tx, b.id, b.status as BookingStatus, b.status as BookingStatus, actor.kind === "customer" ? actor.userId : actor.actorId, `Jadwal diubah dari ${b.startsAt.toISOString()} ke ${new Date(slot.startMs).toISOString()}`);
      });
    } catch (e) {
      if (isExclusionViolation(e)) throw new SlotTakenError();
      throw e;
    }
  }
  await audit({ actorId: actor.kind === "customer" ? actor.userId : actor.actorId, businessId: pre.businessId, action: "booking.reschedule", entity: "booking", entityId: bookingId });
  await sendBookingNotification(bookingId, "booking_rescheduled");
  if (actor.kind === "customer") await sendBookingNotification(bookingId, "booking_rescheduled", {}, { toBusiness: true, toCustomer: false });
}

// ───────────────────────── Operasional: konfirmasi, check-in, selesai, no-show ─────────────────────────

export type OpsCtx = { businessId: string; actorId: string; staffProfileId: string | null; canManage: boolean };

async function findForOps(ctx: OpsCtx, ref: { id?: string; code?: string }) {
  const code = ref.code?.trim();
  const b = await db.booking.findFirst({
    where: {
      businessId: ctx.businessId,
      ...(ref.id ? { id: ref.id } : code ? { OR: [{ qrToken: code }, { reference: code.toUpperCase() }] } : { id: "00000000-0000-0000-0000-000000000000" }),
    },
    include: { business: { include: { settings: true } } },
  });
  if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
  if (!ctx.canManage && b.staffId !== ctx.staffProfileId) throw new BookingError("Booking ini ditugaskan ke staf lain.", "FORBIDDEN");
  return b;
}

export async function confirmManually(ctx: OpsCtx, bookingId: string) {
  const b = await findForOps(ctx, { id: bookingId });
  if (b.status !== "PENDING") throw new BookingError("Hanya booking berstatus menunggu yang dapat dikonfirmasi.", "STATE");
  if (b.requiredPayment > b.paidAmount) throw new BookingError("Booking menunggu pembayaran dari pelanggan.", "STATE");
  await transaction(async (tx) => {
    await lockBooking(tx, b.id);
    await transition(tx, b.id, ["PENDING"], "CONFIRMED", { expiresAt: null }, ctx.actorId, "Dikonfirmasi oleh bisnis");
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "booking.confirm", entity: "booking", entityId: b.id });
  await sendBookingNotification(b.id, "booking_confirmed");
}

export async function checkInBooking(ctx: OpsCtx, ref: { id?: string; code?: string }) {
  const b = await findForOps(ctx, ref);
  if (b.status === "CHECKED_IN") throw new BookingError("Pelanggan sudah check-in.", "STATE");
  if (b.status !== "CONFIRMED") throw new BookingError(`Booking berstatus ${b.status.toLowerCase()} tidak dapat check-in.`, "STATE");
  const opens = b.startsAt.getTime() - (b.business.settings?.checkinOpensMinBefore ?? 60) * MIN;
  if (Date.now() < opens) throw new BookingError(`Check-in dibuka ${formatDateTime(new Date(opens), b.timezone)}.`, "STATE");
  if (Date.now() > b.endsAt.getTime()) throw new BookingError("Waktu layanan sudah berakhir. Tandai sebagai tidak hadir atau selesaikan.", "STATE");
  await transaction(async (tx) => {
    await lockBooking(tx, b.id);
    await transition(tx, b.id, ["CONFIRMED"], "CHECKED_IN", { checkedInAt: new Date() }, ctx.actorId, "Check-in");
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "booking.checkin", entity: "booking", entityId: b.id });
  return b.id;
}

export async function completeBooking(ctx: OpsCtx, bookingId: string) {
  const b = await findForOps(ctx, { id: bookingId });
  if (b.status === "CONFIRMED" && !ctx.canManage) throw new BookingError("Lakukan check-in terlebih dahulu.", "STATE");
  if (b.status !== "CHECKED_IN" && b.status !== "CONFIRMED") throw new BookingError("Booking dengan status ini tidak dapat diselesaikan.", "STATE");
  await transaction(async (tx) => {
    await lockBooking(tx, b.id);
    await transition(tx, b.id, ["CHECKED_IN", "CONFIRMED"], "COMPLETED", { completedAt: new Date() }, ctx.actorId, "Layanan selesai");
    const fresh = await tx.booking.findUniqueOrThrow({ where: { id: b.id } });
    const net = Math.max(0, fresh.paidAmount - fresh.refundedAmount);
    const settings = b.business.settings;
    await bumpCustomer(tx, fresh.customerId, {
      completed: 1,
      spent: net,
      points: settings?.loyaltyEnabled ? loyaltyPoints(net, settings.loyaltyPointsPer10k) : 0,
    });
    if (fresh.paidAmount >= fresh.totalAmount) await tx.invoice.updateMany({ where: { bookingId: b.id, status: "ISSUED" }, data: { status: "PAID", paidAt: new Date() } });
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "booking.complete", entity: "booking", entityId: b.id });
  await sendBookingNotification(b.id, "review_request");
}

export async function markNoShow(ctx: OpsCtx, bookingId: string) {
  if (!ctx.canManage) throw new BookingError("Anda tidak memiliki izin.", "FORBIDDEN");
  const b = await findForOps(ctx, { id: bookingId });
  if (b.status !== "CONFIRMED") throw new BookingError("Hanya booking terkonfirmasi yang dapat ditandai tidak hadir.", "STATE");
  if (Date.now() < b.startsAt.getTime()) throw new BookingError("Booking belum dimulai.", "STATE");
  await transaction(async (tx) => {
    await lockBooking(tx, b.id);
    await transition(tx, b.id, ["CONFIRMED"], "NO_SHOW", {}, ctx.actorId, "Pelanggan tidak hadir");
    await bumpCustomer(tx, b.customerId, { noShow: 1 });
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "booking.no_show", entity: "booking", entityId: b.id });
}

export async function updateBookingNotes(businessId: string, bookingId: string, notes: string) {
  const res = await db.booking.updateMany({ where: { id: bookingId, businessId }, data: { notes } });
  if (res.count === 0) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
}

// ───────────────────────── Kedaluwarsa (job) ─────────────────────────

export async function expirePendingBookings(limit = 200): Promise<number> {
  const stale = await db.booking.findMany({
    where: { status: "PENDING", expiresAt: { lt: new Date() } },
    select: { id: true },
    take: limit,
  });
  let n = 0;
  for (const s of stale) {
    const changed = await transaction(async (tx) => {
      await lockBooking(tx, s.id);
      return expireBookingTx(tx, s.id);
    });
    if (changed) {
      n++;
      await sendBookingNotification(s.id, "booking_expired");
    }
  }
  return n;
}

// ───────────────────────── Query ─────────────────────────

export type BookingFilters = { q?: string; status?: string; paymentStatus?: string; branchId?: string; staffId?: string; from?: Date; to?: Date; page?: number; scope?: "upcoming" | "today" | "past" };

export function buildBookingWhere(businessId: string, f: BookingFilters, onlyStaffId?: string | null): Prisma.BookingWhereInput {
  const and: Prisma.BookingWhereInput[] = [];
  if (f.q) {
    and.push({ OR: [{ reference: { contains: f.q.toUpperCase() } }, { customer: { name: { contains: f.q, mode: "insensitive" } } }, { customer: { email: { contains: f.q, mode: "insensitive" } } }, { customer: { phone: { contains: f.q } } }] });
  }
  if (f.from || f.to) and.push({ startsAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } });
  if (f.scope === "upcoming") and.push({ startsAt: { gte: new Date() }, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] } });
  if (f.scope === "past") and.push({ startsAt: { lt: new Date() } });
  return {
    businessId,
    ...(f.status ? { status: f.status as BookingStatus } : {}),
    ...(f.paymentStatus ? { paymentStatus: f.paymentStatus as "PAID" } : {}),
    ...(f.branchId ? { branchId: f.branchId } : {}),
    ...(onlyStaffId ? { staffId: onlyStaffId } : f.staffId ? { staffId: f.staffId } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

export const bookingListInclude = {
  customer: { select: { id: true, name: true, email: true, phone: true } },
  items: { select: { name: true, quantity: true } },
  staff: { select: { id: true, user: { select: { profile: { select: { fullName: true } } } } } },
  branch: { select: { name: true } },
} satisfies Prisma.BookingInclude;

export async function getBusinessBooking(businessId: string, id: string, onlyStaffId?: string | null) {
  const b = await db.booking.findFirst({
    where: { id, businessId, ...(onlyStaffId ? { staffId: onlyStaffId } : {}) },
    include: {
      customer: true, items: true, branch: true, coupon: { select: { code: true } },
      staff: { select: { id: true, user: { select: { profile: { select: { fullName: true } } } } } },
      resources: { include: { resource: { select: { name: true, type: true } } } },
      history: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "desc" }, include: { refunds: true } },
      refunds: { orderBy: { createdAt: "desc" } },
      invoices: true,
      review: true,
    },
  });
  if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
  return b;
}

export async function getCustomerBooking(userId: string, id: string) {
  const b = await db.booking.findFirst({
    where: { id, userId },
    include: {
      business: { select: { id: true, name: true, slug: true, phone: true, timezone: true, settings: true } },
      branch: true, items: true, coupon: { select: { code: true } },
      staff: { select: { id: true, user: { select: { profile: { select: { fullName: true } } } } } },
      history: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "desc" } },
      refunds: { orderBy: { createdAt: "desc" } },
      invoices: true,
      review: true,
    },
  });
  if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
  return b;
}

export async function listCustomerBookings(userId: string, opts: { tab?: string; page?: number }) {
  const pageSize = 10;
  const page = Math.max(1, opts.page ?? 1);
  const now = new Date();
  const where: Prisma.BookingWhereInput =
    opts.tab === "past"
      ? { userId, OR: [{ startsAt: { lt: now } }, { status: { in: ["CANCELLED", "EXPIRED", "COMPLETED", "NO_SHOW"] } }] }
      : opts.tab === "all"
        ? { userId }
        : { userId, startsAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] } };
  const [items, total] = await Promise.all([
    db.booking.findMany({
      where, orderBy: { startsAt: opts.tab === "past" || opts.tab === "all" ? "desc" : "asc" }, skip: (page - 1) * pageSize, take: pageSize,
      include: { business: { select: { name: true, slug: true, logoUrl: true } }, items: { select: { name: true } }, branch: { select: { name: true } }, review: { select: { id: true } } },
    }),
    db.booking.count({ where }),
  ]);
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Verifikasi publik via QR — hanya informasi minimal. */
export async function verifyByQr(token: string) {
  const b = await db.booking.findUnique({
    where: { qrToken: token },
    select: {
      reference: true, status: true, startsAt: true, endsAt: true, timezone: true, partySize: true, paymentStatus: true,
      business: { select: { name: true } }, branch: { select: { name: true } }, items: { select: { name: true } }, customer: { select: { name: true } },
    },
  });
  if (!b) return null;
  const parts = b.customer.name.split(" ");
  const masked = parts.map((p, i) => (i === 0 ? p : `${p[0] ?? ""}.`)).join(" ");
  return { ...b, customerName: masked };
}

export function remainingBalance(b: { totalAmount: number; paidAmount: number; refundedAmount: number; status: string }) {
  if (["CANCELLED", "EXPIRED", "NO_SHOW"].includes(b.status)) return 0;
  return Math.max(0, b.totalAmount - b.paidAmount);
}

export { derivePaymentStatus };
export function startOfDayZone(tz: string) {
  return DateTime.now().setZone(tz).startOf("day");
}

/** Daftar booking hari ini (zona waktu bisnis) untuk halaman check-in. Staf tanpa `booking:manage` hanya melihat miliknya. */
export async function listTodayForCheckin(businessId: string, tz: string, onlyStaffId: string | null) {
  const now = DateTime.now().setZone(tz);
  const rows = await db.booking.findMany({
    where: {
      businessId,
      startsAt: { gte: now.startOf("day").toJSDate(), lte: now.endOf("day").toJSDate() },
      status: { in: ["CONFIRMED", "CHECKED_IN"] },
      ...(onlyStaffId ? { staffId: onlyStaffId } : {}),
    },
    orderBy: { startsAt: "asc" },
    take: 100,
    select: {
      id: true, reference: true, status: true, startsAt: true, endsAt: true, partySize: true,
      customer: { select: { name: true } }, items: { select: { name: true } }, staff: { select: { user: { select: { profile: { select: { fullName: true } } } } } },
    },
  });
  return rows;
}
