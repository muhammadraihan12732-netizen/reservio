/**
 * Pembayaran. Prinsip:
 *  - Status booking TIDAK pernah berubah karena klaim klien; hanya karena notifikasi gateway yang
 *    (1) bertanda tangan valid, (2) nominalnya cocok, dan (3) bila memungkinkan dikonfirmasi ulang server-ke-server.
 *  - Setiap notifikasi diproses sekali (kunci unik provider+eventKey di payment_transactions).
 *  - Pembayaran ganda dicegah oleh kunci idempotensi (unique) dan pemakaian ulang pembayaran PENDING.
 */
import { db, transaction, isUniqueViolation, Prisma } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { audit } from "~/lib/audit.server";
import { randomInt } from "node:crypto";
import { randomToken } from "~/lib/utils/crypto.server";
import { MIN } from "~/lib/utils/time";
import {
  buildMockNotification, getPaymentProvider, getProviderByName, mapOutcome,
  type NormalizedNotification, type PaymentProvider,
} from "~/services/payment.server";
import { notifyBusinessMembers } from "~/services/notification.server";
import { confirmBookingTx, sendBookingNotification, BookingError } from "~/modules/bookings/bookings.server";
import { derivePaymentStatus } from "~/modules/bookings/bookings.rules";
import { queueRefunds, processRefund } from "./refunds.server";
import { activateFromPayment, getSubscription, planPrice } from "~/modules/subscriptions/subscriptions.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";
import { formatDateTime, formatRupiah, formatShortDate } from "~/lib/utils/format";
import type { InvoiceData } from "~/services/document.server";

export class PaymentError extends Error {}

// ───────────────────────── Invoice ─────────────────────────

function invoiceNumber() {
  const d = new Date();
  return `INV-${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(randomInt(0, 1_000_000)).padStart(6, "0")}`;
}

async function ensureBookingInvoice(tx: Prisma.TransactionClient, b: { id: string; businessId: string; totalAmount: number; paidAmount: number }, paymentId: string) {
  const status = b.paidAmount >= b.totalAmount ? "PAID" : "ISSUED";
  const existing = await tx.invoice.findFirst({ where: { bookingId: b.id, type: "BOOKING" } });
  if (existing) {
    await tx.invoice.update({ where: { id: existing.id }, data: { amount: b.totalAmount, status, paymentId, paidAt: status === "PAID" ? new Date() : null } });
    return;
  }
  await tx.invoice.create({
    data: { number: invoiceNumber(), type: "BOOKING", businessId: b.businessId, bookingId: b.id, paymentId, amount: b.totalAmount, status, paidAt: status === "PAID" ? new Date() : null, description: "Booking layanan" },
  });
}

// ───────────────────────── Checkout booking ─────────────────────────

export async function startBookingPayment(userId: string, bookingId: string, kind: "required" | "balance" = "required") {
  const b = await db.booking.findFirst({
    where: { id: bookingId, userId },
    include: { customer: true, business: { select: { id: true, slug: true, name: true } }, items: { select: { name: true } } },
  });
  if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");

  let amount: number;
  let type: "DEPOSIT" | "FULL" | "BALANCE";
  let expiresAt: Date;
  if (kind === "required") {
    if (b.status !== "PENDING") throw new PaymentError("Booking ini tidak sedang menunggu pembayaran.");
    if (b.expiresAt && b.expiresAt.getTime() <= Date.now()) throw new PaymentError("Waktu pembayaran booking ini sudah habis.");
    amount = b.requiredPayment - b.paidAmount;
    type = b.requiredPayment >= b.totalAmount ? "FULL" : "DEPOSIT";
    expiresAt = b.expiresAt ?? new Date(Date.now() + 30 * MIN);
  } else {
    if (b.status !== "CONFIRMED" && b.status !== "CHECKED_IN") throw new PaymentError("Pelunasan hanya untuk booking yang sudah terkonfirmasi.");
    amount = b.totalAmount - b.paidAmount;
    type = "BALANCE";
    expiresAt = new Date(Date.now() + 24 * 60 * MIN);
  }
  if (amount <= 0) throw new PaymentError("Tidak ada pembayaran yang perlu dilakukan.");

  const reusable = await db.payment.findFirst({
    where: { bookingId: b.id, type, status: "PENDING", amount, checkoutUrl: { not: null }, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (reusable?.checkoutUrl) return { url: reusable.checkoutUrl, paymentId: reusable.id };

  const attempt = await db.payment.count({ where: { bookingId: b.id, type } });
  const provider = getPaymentProvider();
  let payment;
  try {
    payment = await db.payment.create({
      data: {
        businessId: b.businessId, bookingId: b.id, type, provider: provider.name, status: "PENDING", amount,
        providerOrderId: `${b.reference}-${randomToken(3)}`,
        idempotencyKey: `bk:${b.id}:${type}:${amount}:${attempt}`,
        expiresAt, createdBy: userId,
      },
    });
  } catch (e) {
    if (isUniqueViolation(e, "idempotencyKey")) {
      const again = await db.payment.findFirst({ where: { bookingId: b.id, type, status: "PENDING", checkoutUrl: { not: null } }, orderBy: { createdAt: "desc" } });
      if (again?.checkoutUrl) return { url: again.checkoutUrl, paymentId: again.id };
      throw new PaymentError("Pembayaran sedang diproses. Coba lagi sebentar lagi.");
    }
    throw e;
  }

  try {
    const res = await provider.createTransaction({
      orderId: payment.providerOrderId,
      amount,
      customer: { name: b.customer.name, email: b.customer.email ?? "", phone: b.customer.phone },
      itemName: `${b.items.map((i) => i.name).join(", ")} (${b.reference})`,
      returnUrl: `${env.APP_URL}/booking/${b.business.slug}/result?booking=${b.id}`,
      expiresMinutes: Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / MIN)),
    });
    await db.payment.update({ where: { id: payment.id }, data: { checkoutUrl: res.redirectUrl, checkoutToken: res.token ?? null } });
    return { url: res.redirectUrl, paymentId: payment.id };
  } catch (e) {
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: e instanceof Error ? e.message.slice(0, 300) : "Gagal membuat transaksi" } });
    console.error("[payment] createTransaction gagal", e);
    throw new PaymentError("Gagal menghubungi gateway pembayaran. Silakan coba lagi.");
  }
}

// ───────────────────────── Checkout langganan ─────────────────────────

export async function startSubscriptionCheckout(ctx: { businessId: string; businessName: string; user: { id: string; fullName: string; email: string; phone: string | null } }, planKey: string, cycle: "MONTHLY" | "YEARLY") {
  const plan = await db.subscriptionPlan.findUnique({ where: { key: planKey } });
  if (!plan || !plan.isActive) throw new PaymentError("Paket tidak ditemukan.");
  const amount = planPrice(plan, cycle);
  if (amount <= 0) throw new PaymentError("Paket ini gratis. Gunakan opsi downgrade.");
  const sub = await getSubscription(ctx.businessId);
  if (!sub) throw new PaymentError("Langganan tidak ditemukan.");

  const reusable = await db.payment.findFirst({
    where: { businessId: ctx.businessId, subscriptionId: sub.id, type: "SUBSCRIPTION", planKey, billingCycle: cycle, status: "PENDING", checkoutUrl: { not: null }, expiresAt: { gt: new Date() } },
  });
  if (reusable?.checkoutUrl) return { url: reusable.checkoutUrl };

  const provider = getPaymentProvider();
  const orderId = `SUB-${ctx.businessId.slice(0, 8)}-${randomToken(4)}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * MIN);
  const payment = await db.payment.create({
    data: {
      businessId: ctx.businessId, subscriptionId: sub.id, planKey, billingCycle: cycle, type: "SUBSCRIPTION", provider: provider.name,
      amount, providerOrderId: orderId, idempotencyKey: `sub:${sub.id}:${planKey}:${cycle}:${randomToken(6)}`, expiresAt, createdBy: ctx.user.id,
    },
  });
  await db.invoice.create({
    data: { number: invoiceNumber(), type: "SUBSCRIPTION", businessId: ctx.businessId, subscriptionId: sub.id, paymentId: payment.id, amount, status: "ISSUED", description: `Langganan ${plan.name} (${cycle === "YEARLY" ? "tahunan" : "bulanan"})` },
  });
  try {
    const res = await provider.createTransaction({
      orderId, amount, customer: { name: ctx.user.fullName, email: ctx.user.email, phone: ctx.user.phone },
      itemName: `Langganan ${plan.name} - ${ctx.businessName}`, returnUrl: `${env.APP_URL}/business/subscription?paid=1`, expiresMinutes: 24 * 60,
    });
    await db.payment.update({ where: { id: payment.id }, data: { checkoutUrl: res.redirectUrl, checkoutToken: res.token ?? null } });
    return { url: res.redirectUrl };
  } catch (e) {
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: e instanceof Error ? e.message.slice(0, 300) : "Gagal" } });
    await db.invoice.updateMany({ where: { paymentId: payment.id }, data: { status: "VOID" } });
    throw new PaymentError("Gagal menghubungi gateway pembayaran. Silakan coba lagi.");
  }
}

// ───────────────────────── Penyelesaian pembayaran booking ─────────────────────────

/** Terapkan pembayaran PAID ke booking (di dalam transaksi). */
async function settleBookingPayment(tx: Prisma.TransactionClient, payment: { id: string; bookingId: string | null; amount: number }) {
  const result = { confirmed: false, refundIds: [] as string[], bookingId: payment.bookingId };
  if (!payment.bookingId) return result;
  await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${payment.bookingId}::uuid FOR UPDATE`;
  const b = await tx.booking.findUnique({ where: { id: payment.bookingId } });
  if (!b) return result;

  const paidAmount = b.paidAmount + payment.amount;
  if (b.status === "CANCELLED" || b.status === "EXPIRED") {
    // Dana masuk setelah booking tidak aktif → kembalikan penuh.
    await tx.booking.update({ where: { id: b.id }, data: { paidAmount } });
    result.refundIds = await queueRefunds(tx, b.id, payment.amount, "Pembayaran diterima setelah booking tidak aktif");
    return result;
  }
  if (b.status === "PENDING" && paidAmount >= b.requiredPayment) {
    result.confirmed = await confirmBookingTx(tx, b.id, null, "Pembayaran terverifikasi");
  }
  const updated = await tx.booking.update({
    where: { id: b.id },
    data: { paidAmount, paymentStatus: derivePaymentStatus({ totalAmount: b.totalAmount, requiredPayment: b.requiredPayment, paidAmount, refundedAmount: b.refundedAmount }) },
  });
  await ensureBookingInvoice(tx, updated, payment.id);
  return result;
}

// ───────────────────────── Webhook / sinkronisasi ─────────────────────────

export type NotificationResult = { status: number; body: string };

export async function handleProviderNotification(provider: PaymentProvider, payload: unknown): Promise<NotificationResult> {
  const parsed = provider.parseNotification(payload);
  if (!parsed) return { status: 400, body: "payload tidak valid" };
  if (!parsed.signatureValid) {
    console.warn("[webhook] tanda tangan tidak valid untuk order", parsed.notification.orderId);
    return { status: 401, body: "tanda tangan tidak valid" };
  }
  const payment = await db.payment.findUnique({ where: { providerOrderId: parsed.notification.orderId } });
  if (!payment) return { status: 200, body: "order tidak dikenal (diabaikan)" };
  if (payment.provider !== provider.name) return { status: 400, body: "provider tidak cocok" };

  // Verifikasi ulang server-ke-server (sumber kebenaran). Jika tidak tersedia, percaya payload bertanda tangan.
  let n = parsed.notification;
  try {
    const verified = await provider.fetchStatus(n.orderId);
    if (verified) n = { ...verified, orderId: n.orderId };
  } catch (e) {
    console.warn("[webhook] verifikasi status gagal, memakai payload bertanda tangan", e);
  }
  if (n.grossAmount !== payment.amount) {
    console.error(`[webhook] nominal tidak cocok untuk ${n.orderId}: gateway=${n.grossAmount} db=${payment.amount}`);
    return { status: 400, body: "nominal tidak cocok" };
  }
  const res = await applyNotification(payment.id, provider.name, n);
  return { status: 200, body: res.duplicate ? "duplikat (diabaikan)" : "ok" };
}

async function applyNotification(paymentId: string, providerName: "MIDTRANS" | "MOCK", n: NormalizedNotification): Promise<{ duplicate: boolean }> {
  const eventKey = [n.orderId, n.transactionId ?? "", n.transactionStatus, n.fraudStatus ?? ""].join(":");
  let outcome: { paid: boolean; confirmed: boolean; refundIds: string[]; bookingId: string | null; subscription: { businessId: string; planName: string; periodEnd: Date } | null; paymentAmount: number; businessId: string };

  try {
    outcome = await transaction(async (tx) => {
      await tx.paymentTransaction.create({
        data: {
          paymentId, provider: providerName, eventKey, providerTransactionId: n.transactionId, transactionStatus: n.transactionStatus,
          grossAmount: n.grossAmount, signatureValid: true, rawPayload: n.raw as Prisma.InputJsonValue,
        },
      });
      await tx.$queryRaw`SELECT "id" FROM "payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
      const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const o = mapOutcome(n);
      const base = { paid: false, confirmed: false, refundIds: [] as string[], bookingId: p.bookingId, subscription: null, paymentAmount: p.amount, businessId: p.businessId };

      if (o === "PAID") {
        if (p.status === "PAID") return base; // sudah dibayar (mis. event berbeda untuk transaksi yang sama)
        await tx.payment.update({ where: { id: p.id }, data: { status: "PAID", paidAt: new Date(), method: n.paymentType, failureReason: null } });
        if (p.type === "SUBSCRIPTION") {
          const act = await activateFromPayment(tx, { id: p.id, businessId: p.businessId, subscriptionId: p.subscriptionId, planKey: p.planKey, billingCycle: p.billingCycle });
          return { ...base, paid: true, subscription: act ? { businessId: p.businessId, planName: act.plan.name, periodEnd: act.subscription.currentPeriodEnd } : null };
        }
        const s = await settleBookingPayment(tx, p);
        return { ...base, paid: true, confirmed: s.confirmed, refundIds: s.refundIds };
      }
      if (p.status === "PENDING") {
        if (o === "FAILED") await tx.payment.update({ where: { id: p.id }, data: { status: "FAILED", failureReason: `Gateway: ${n.transactionStatus}` } });
        else if (o === "EXPIRED") await tx.payment.update({ where: { id: p.id }, data: { status: "EXPIRED" } });
        else if (o === "CANCELLED") await tx.payment.update({ where: { id: p.id }, data: { status: "CANCELLED" } });
        if (o === "FAILED" || o === "EXPIRED" || o === "CANCELLED") await tx.invoice.updateMany({ where: { paymentId: p.id, type: "SUBSCRIPTION", status: "ISSUED" }, data: { status: "VOID" } });
      }
      return base;
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { duplicate: true };
    throw e;
  }

  // Efek samping setelah commit
  for (const id of outcome.refundIds) await processRefund(id).catch((e) => console.error("[refund] gagal", e));
  if (outcome.paid && outcome.bookingId) {
    await audit({ businessId: outcome.businessId, action: "payment.paid", entity: "booking", entityId: outcome.bookingId, metadata: { amount: outcome.paymentAmount } });
    if (outcome.confirmed) await sendBookingNotification(outcome.bookingId, "booking_confirmed");
    await sendBookingNotification(outcome.bookingId, "payment_received", { amount: formatRupiah(outcome.paymentAmount) });
  }
  if (outcome.paid && outcome.subscription) {
    await notifyBusinessMembers(outcome.subscription.businessId, "subscription:manage", {
      templateKey: "subscription_activated", channels: ["IN_APP", "EMAIL"], link: "/business/subscription",
      vars: { plan: outcome.subscription.planName, business: "", date: formatShortDate(outcome.subscription.periodEnd) },
    });
    await audit({ businessId: outcome.businessId, action: "subscription.paid", entity: "subscription", metadata: { plan: outcome.subscription.planName } });
  }
  return { duplicate: false };
}

/** Sinkronisasi aktif (mis. saat pelanggan kembali dari gateway sebelum webhook tiba). */
export async function syncPendingPayments(bookingId: string): Promise<void> {
  const pending = await db.payment.findMany({ where: { bookingId, status: "PENDING" }, take: 5 });
  for (const p of pending) {
    const provider = getProviderByName(p.provider);
    if (!provider) continue;
    try {
      const n = await provider.fetchStatus(p.providerOrderId);
      if (n && n.grossAmount === p.amount) await applyNotification(p.id, provider.name, n);
    } catch (e) {
      console.warn("[payment] sinkronisasi gagal", p.providerOrderId, e);
    }
  }
}

export async function syncPendingSubscriptionPayments(businessId: string): Promise<void> {
  const pending = await db.payment.findMany({ where: { businessId, type: "SUBSCRIPTION", status: "PENDING" }, take: 5 });
  for (const p of pending) {
    const provider = getProviderByName(p.provider);
    if (!provider) continue;
    try {
      const n = await provider.fetchStatus(p.providerOrderId);
      if (n && n.grossAmount === p.amount) await applyNotification(p.id, provider.name, n);
    } catch (e) {
      console.warn("[payment] sinkronisasi langganan gagal", e);
    }
  }
}

/** Simulasi gateway untuk development. Melewati verifikasi tanda tangan yang sama dengan webhook asli. */
export async function simulateMockPayment(orderId: string, status: "settlement" | "deny" | "expire" | "cancel") {
  if (env.isProd) throw new PaymentError("Simulasi pembayaran dinonaktifkan di production.");
  const provider = getProviderByName("MOCK");
  const payment = await db.payment.findUnique({ where: { providerOrderId: orderId }, include: { booking: { select: { reference: true, business: { select: { slug: true } } } } } });
  if (!provider || !payment || payment.provider !== "MOCK") throw new PaymentError("Transaksi mock tidak ditemukan.");
  const res = await handleProviderNotification(provider, buildMockNotification(orderId, payment.amount, status));
  if (res.status !== 200) throw new PaymentError(`Simulasi ditolak: ${res.body}`);
  return payment;
}

// ───────────────────────── Pembayaran manual (kasir) ─────────────────────────

export async function recordManualPayment(ctx: { businessId: string; actorId: string }, bookingId: string, amount: number, method: string) {
  const out = await transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${bookingId}::uuid AND "businessId" = ${ctx.businessId}::uuid FOR UPDATE`;
    const b = await tx.booking.findFirst({ where: { id: bookingId, businessId: ctx.businessId } });
    if (!b) throw new BookingError("Booking tidak ditemukan.", "NOT_FOUND");
    if (["CANCELLED", "EXPIRED", "NO_SHOW"].includes(b.status)) throw new PaymentError("Tidak dapat mencatat pembayaran untuk booking dengan status ini.");
    const due = b.totalAmount - b.paidAmount;
    if (amount <= 0 || amount > due) throw new PaymentError(`Nominal harus antara Rp1 dan sisa tagihan (${formatRupiah(due)}).`);
    const p = await tx.payment.create({
      data: {
        businessId: ctx.businessId, bookingId, type: b.paidAmount === 0 && amount >= b.totalAmount ? "FULL" : b.paidAmount === 0 ? "DEPOSIT" : "BALANCE",
        provider: "MANUAL", status: "PAID", amount, method, paidAt: new Date(), providerOrderId: `MAN-${b.reference}-${randomToken(3)}`,
        idempotencyKey: `manual:${randomToken(12)}`, createdBy: ctx.actorId,
      },
    });
    const s = await settleBookingPayment(tx, p);
    return { s, amount };
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "payment.manual", entity: "booking", entityId: bookingId, metadata: { amount, method } });
  if (out.s.confirmed) await sendBookingNotification(bookingId, "booking_confirmed");
  await sendBookingNotification(bookingId, "payment_received", { amount: formatRupiah(amount) });
  return out;
}

// ───────────────────────── Query ─────────────────────────

export async function listBusinessPayments(businessId: string, opts: { status?: string; type?: string; q?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 20);
  const where: Prisma.PaymentWhereInput = {
    businessId,
    type: { not: "SUBSCRIPTION" },
    ...(opts.status ? { status: opts.status as "PAID" } : {}),
    ...(opts.type ? { type: opts.type as "FULL" } : {}),
    ...(opts.q ? { OR: [{ providerOrderId: { contains: opts.q, mode: "insensitive" } }, { booking: { reference: { contains: opts.q.toUpperCase() } } }, { booking: { customer: { name: { contains: opts.q, mode: "insensitive" } } } }] } : {}),
  };
  const [items, total, sums] = await Promise.all([
    db.payment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { booking: { select: { id: true, reference: true, customer: { select: { name: true } } } }, refunds: { select: { amount: true, status: true } } } }),
    db.payment.count({ where }),
    db.payment.aggregate({ where: { businessId, status: "PAID", type: { not: "SUBSCRIPTION" } }, _sum: { amount: true } }),
  ]);
  const refunded = await db.refund.aggregate({ where: { booking: { businessId }, status: "PROCESSED" }, _sum: { amount: true } });
  return { items, pagination: pageMeta(page, pageSize, total), totalPaid: sums._sum.amount ?? 0, totalRefunded: refunded._sum.amount ?? 0 };
}

export async function listCustomerPayments(userId: string, page = 1) {
  const { skip, take, page: p, pageSize } = paginate(page, 15);
  const where: Prisma.PaymentWhereInput = { booking: { userId } };
  const [items, total] = await Promise.all([
    db.payment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { booking: { select: { id: true, reference: true, business: { select: { name: true } } } }, refunds: { select: { amount: true, status: true } } } }),
    db.payment.count({ where }),
  ]);
  return { items, pagination: pageMeta(p, pageSize, total) };
}

export async function listCustomerInvoices(userId: string, page = 1) {
  const { skip, take, page: p, pageSize } = paginate(page, 15);
  const where: Prisma.InvoiceWhereInput = { type: "BOOKING", booking: { userId } };
  const [items, total] = await Promise.all([
    db.invoice.findMany({ where, orderBy: { issuedAt: "desc" }, skip, take, include: { booking: { select: { id: true, reference: true } }, business: { select: { name: true } } } }),
    db.invoice.count({ where }),
  ]);
  return { items, pagination: pageMeta(p, pageSize, total) };
}

export async function listSubscriptionInvoices(businessId: string) {
  return db.invoice.findMany({ where: { businessId, type: "SUBSCRIPTION" }, orderBy: { issuedAt: "desc" }, take: 20 });
}

/** Data invoice untuk PDF. `access` menentukan siapa yang berhak. */
export async function getInvoiceForPdf(id: string, access: { userId: string } | { businessId: string }): Promise<InvoiceData | null> {
  const inv = await db.invoice.findFirst({
    where: {
      id,
      ...("businessId" in access ? { businessId: access.businessId } : { type: "BOOKING", booking: { userId: access.userId } }),
    },
    include: {
      business: { select: { name: true, timezone: true } },
      booking: { include: { customer: true, items: true, business: { select: { timezone: true } } } },
      subscription: { include: { business: { select: { name: true } }, plan: true } },
    },
  });
  if (!inv) return null;
  const statusLabel = inv.status === "PAID" ? "LUNAS" : inv.status === "REFUNDED" ? "DIREFUND" : inv.status === "VOID" ? "BATAL" : "BELUM LUNAS";
  if (inv.booking) {
    const b = inv.booking;
    return {
      number: inv.number, issuedAt: formatDateTime(inv.issuedAt, b.timezone), status: statusLabel, businessName: inv.business.name,
      customerName: b.customer.name, customerEmail: b.customer.email, bookingReference: b.reference,
      scheduleText: formatDateTime(b.startsAt, b.timezone),
      lines: b.items.map((i) => ({ description: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
      discount: b.discountAmount, total: b.totalAmount, paid: b.paidAmount, refunded: b.refundedAmount,
    };
  }
  return {
    number: inv.number, issuedAt: formatDateTime(inv.issuedAt, inv.business.timezone), status: statusLabel, businessName: "Reservio",
    customerName: inv.business.name, lines: [{ description: inv.description ?? "Langganan Reservio", quantity: 1, unitPrice: inv.amount }],
    discount: 0, total: inv.amount, paid: inv.status === "PAID" ? inv.amount : 0, refunded: 0,
  };
}

