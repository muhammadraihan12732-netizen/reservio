/**
 * Refund: pembuatan antrean refund (di dalam transaksi pembatalan) dan eksekusi ke provider.
 * Eksekusi idempoten: hanya refund berstatus PENDING yang diproses, dan finalisasi memakai update bersyarat.
 */
import { db, transaction, type Prisma } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { getProviderByName } from "~/services/payment.server";
import { notify } from "~/services/notification.server";
import { allocateRefund, derivePaymentStatus } from "~/modules/bookings/bookings.rules";
import { formatRupiah } from "~/lib/utils/format";

export class RefundError extends Error {}

/** Membuat baris refund (PENDING) yang dialokasikan ke pembayaran yang sudah PAID. Dipanggil di dalam transaksi. */
export async function queueRefunds(
  tx: Prisma.TransactionClient,
  bookingId: string,
  amount: number,
  reason: string,
  requestedBy?: string | null,
): Promise<string[]> {
  if (amount <= 0) return [];
  const payments = await tx.payment.findMany({
    where: { bookingId, status: "PAID", type: { not: "SUBSCRIPTION" } },
    orderBy: { paidAt: "desc" },
    include: { refunds: { where: { status: { in: ["PENDING", "PROCESSED"] } }, select: { amount: true } } },
  });
  const alloc = allocateRefund(
    payments.map((p) => ({ id: p.id, amount: p.amount, refunded: p.refunds.reduce((a, r) => a + r.amount, 0) })),
    amount,
  );
  const ids: string[] = [];
  for (const a of alloc) {
    const r = await tx.refund.create({ data: { paymentId: a.paymentId, bookingId, amount: a.amount, reason, requestedBy: requestedBy ?? null } });
    ids.push(r.id);
  }
  return ids;
}

export async function processRefund(refundId: string): Promise<{ status: "PROCESSED" | "PENDING"; message?: string }> {
  const refund = await db.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
  if (!refund) throw new RefundError("Refund tidak ditemukan.");
  if (refund.status !== "PENDING") return { status: "PROCESSED" };

  const payment = refund.payment;
  if (payment.provider === "MANUAL") {
    const message = "Pembayaran manual/tunai: kembalikan dana langsung ke pelanggan, lalu tandai refund sebagai selesai.";
    await db.refund.update({ where: { id: refund.id }, data: { failureReason: message } });
    return { status: "PENDING", message };
  }
  const provider = getProviderByName(payment.provider);
  if (!provider) {
    const message = "Provider pembayaran tidak tersedia untuk refund.";
    await db.refund.update({ where: { id: refund.id }, data: { failureReason: message } });
    return { status: "PENDING", message };
  }
  try {
    const res = await provider.refund({ orderId: payment.providerOrderId, amount: refund.amount, reason: refund.reason ?? "Refund booking", refundKey: refund.id });
    if (res.ok) {
      await finalizeRefund(refund.id, res.providerRefundId);
      return { status: "PROCESSED" };
    }
    const message = res.manual
      ? `Refund otomatis tidak didukung untuk metode ini (${res.error ?? "ditolak gateway"}). Proses manual lalu tandai selesai.`
      : res.error ?? "Refund gagal.";
    await db.refund.update({ where: { id: refund.id }, data: { failureReason: message } });
    return { status: "PENDING", message };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Refund gagal.";
    await db.refund.update({ where: { id: refund.id }, data: { failureReason: message } });
    return { status: "PENDING", message };
  }
}

export async function finalizeRefund(refundId: string, providerRefundId?: string) {
  const done = await transaction(async (tx) => {
    const claimed = await tx.refund.updateMany({
      where: { id: refundId, status: "PENDING" },
      data: { status: "PROCESSED", processedAt: new Date(), providerRefundId: providerRefundId ?? null, failureReason: null },
    });
    if (claimed.count === 0) return null; // sudah diproses (idempoten)
    const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { booking: true } });
    const b = await tx.booking.update({ where: { id: refund.bookingId }, data: { refundedAmount: { increment: refund.amount } } });
    await tx.booking.update({
      where: { id: b.id },
      data: { paymentStatus: derivePaymentStatus({ totalAmount: b.totalAmount, requiredPayment: b.requiredPayment, paidAmount: b.paidAmount, refundedAmount: b.refundedAmount }) },
    });
    if (b.refundedAmount >= b.paidAmount && b.paidAmount > 0) {
      await tx.invoice.updateMany({ where: { bookingId: b.id }, data: { status: "REFUNDED" } });
    }
    return { refund, booking: b };
  });
  if (!done) return;
  const full = await db.booking.findUnique({ where: { id: done.booking.id }, include: { customer: true } });
  if (full) {
    await notify({
      templateKey: "refund_processed",
      userId: full.customer.userId,
      to: full.customer.userId ? undefined : { email: full.customer.email ?? undefined, phone: full.customer.phone ?? undefined },
      businessId: full.businessId,
      channels: ["IN_APP", "EMAIL"],
      link: `/account/bookings/${full.id}`,
      vars: { amount: formatRupiah(done.refund.amount), reference: full.reference },
    });
  }
}

export async function markRefundProcessedManually(businessId: string, actorId: string, refundId: string) {
  const refund = await db.refund.findFirst({ where: { id: refundId, booking: { businessId } } });
  if (!refund) throw new RefundError("Refund tidak ditemukan.");
  if (refund.status !== "PENDING") throw new RefundError("Refund sudah diproses.");
  await finalizeRefund(refund.id, "manual");
  await audit({ actorId, businessId, action: "refund.manual_processed", entity: "refund", entityId: refund.id });
}

export async function retryRefund(businessId: string, actorId: string, refundId: string) {
  const refund = await db.refund.findFirst({ where: { id: refundId, booking: { businessId } } });
  if (!refund) throw new RefundError("Refund tidak ditemukan.");
  const res = await processRefund(refund.id);
  await audit({ actorId, businessId, action: "refund.retry", entity: "refund", entityId: refund.id });
  return res;
}

/** Refund manual oleh bisnis (di luar pembatalan), mis. kompensasi. Nominal dibatasi sisa dana yang bisa direfund. */
export async function createManualRefund(businessId: string, actorId: string, bookingId: string, amount: number, reason: string) {
  const ids = await transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${bookingId}::uuid AND "businessId" = ${businessId}::uuid FOR UPDATE`;
    const b = await tx.booking.findFirst({ where: { id: bookingId, businessId } });
    if (!b) throw new RefundError("Booking tidak ditemukan.");
    const pending = await tx.refund.aggregate({ where: { bookingId, status: { in: ["PENDING", "PROCESSED"] } }, _sum: { amount: true } });
    const available = b.paidAmount - (pending._sum.amount ?? 0);
    if (amount <= 0 || amount > available) throw new RefundError(`Nominal refund maksimal ${formatRupiah(Math.max(0, available))}.`);
    return queueRefunds(tx, bookingId, amount, reason, actorId);
  });
  if (ids.length === 0) throw new RefundError("Tidak ada pembayaran yang dapat direfund.");
  await audit({ actorId, businessId, action: "refund.create", entity: "booking", entityId: bookingId, metadata: { amount } });
  const results = [];
  for (const id of ids) results.push(await processRefund(id));
  return results;
}

export function listRefunds(businessId: string, status?: string) {
  return db.refund.findMany({
    where: { booking: { businessId }, ...(status === "PENDING" || status === "PROCESSED" || status === "FAILED" ? { status } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { booking: { select: { id: true, reference: true, customer: { select: { name: true } } } }, payment: { select: { provider: true, method: true } } },
  });
}
