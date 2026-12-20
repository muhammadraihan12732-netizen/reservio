/**
 * Tugas terjadwal. Setiap tugas idempoten dan aman dijalankan berulang kali / oleh beberapa instance.
 */
import { db } from "~/lib/db.server";
import { MIN, HOUR } from "~/lib/utils/time";
import { expirePendingBookings, sendBookingNotification } from "~/modules/bookings/bookings.server";
import { processSubscriptionLifecycle } from "~/modules/subscriptions/subscriptions.server";
import { processRefund } from "~/modules/payments/refunds.server";
import { syncPendingPayments } from "~/modules/payments/payments.server";

export const TASKS = {
  /** Kedaluwarsakan booking PENDING & lepaskan slot. */
  async expireBookings() {
    return { expired: await expirePendingBookings() };
  },

  /** Pengingat booking H-X jam (sesuai pengaturan bisnis) dan pengingat pembayaran. */
  async sendReminders() {
    const now = new Date();
    let reminders = 0;
    let payReminders = 0;

    const businesses = await db.businessSetting.findMany({ select: { businessId: true, reminderHoursBefore: true } });
    for (const s of businesses) {
      const due = await db.booking.findMany({
        where: {
          businessId: s.businessId, status: "CONFIRMED", reminderSentAt: null,
          startsAt: { gt: now, lte: new Date(now.getTime() + s.reminderHoursBefore * HOUR) },
        },
        select: { id: true },
        take: 100,
      });
      for (const b of due) {
        // klaim dulu agar tidak terkirim ganda oleh worker lain
        const claimed = await db.booking.updateMany({ where: { id: b.id, reminderSentAt: null }, data: { reminderSentAt: now } });
        if (claimed.count === 1) {
          await sendBookingNotification(b.id, "booking_reminder");
          reminders++;
        }
      }
    }

    const pays = await db.booking.findMany({
      where: { status: "PENDING", requiredPayment: { gt: 0 }, paymentReminderSentAt: null, expiresAt: { gt: now, lte: new Date(now.getTime() + 10 * MIN) } },
      select: { id: true },
      take: 100,
    });
    for (const b of pays) {
      const claimed = await db.booking.updateMany({ where: { id: b.id, paymentReminderSentAt: null }, data: { paymentReminderSentAt: now } });
      if (claimed.count === 1) {
        await sendBookingNotification(b.id, "payment_reminder");
        payReminders++;
      }
    }
    return { reminders, payReminders };
  },

  async subscriptions() {
    return processSubscriptionLifecycle();
  },

  /** Cek ulang pembayaran PENDING yang belum menerima webhook (jaring pengaman). */
  async reconcilePayments() {
    const stale = await db.payment.findMany({
      where: { status: "PENDING", bookingId: { not: null }, createdAt: { lt: new Date(Date.now() - 5 * MIN) }, expiresAt: { gt: new Date(Date.now() - HOUR) } },
      select: { bookingId: true },
      distinct: ["bookingId"],
      take: 50,
    });
    for (const p of stale) if (p.bookingId) await syncPendingPayments(p.bookingId);
    return { checked: stale.length };
  },

  /** Coba ulang refund otomatis yang tertunda karena gangguan gateway (bukan yang butuh proses manual). */
  async retryRefunds() {
    const pending = await db.refund.findMany({
      where: { status: "PENDING", payment: { provider: { not: "MANUAL" } }, createdAt: { gt: new Date(Date.now() - 3 * 86_400_000) }, OR: [{ failureReason: null }, { failureReason: { contains: "timeout", mode: "insensitive" } }, { failureReason: { contains: "fetch", mode: "insensitive" } }] },
      select: { id: true },
      take: 20,
    });
    for (const r of pending) await processRefund(r.id);
    return { retried: pending.length };
  },

  async cleanup() {
    const [sessions, tokens] = await Promise.all([
      db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      db.verificationToken.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } }),
    ]);
    return { sessions: sessions.count, tokens: tokens.count };
  },
} as const;

export type TaskName = keyof typeof TASKS;

export async function runTask(name: TaskName) {
  const started = Date.now();
  try {
    const result = await TASKS[name]();
    return { name, ok: true as const, ms: Date.now() - started, result };
  } catch (e) {
    console.error(`[job:${name}] gagal`, e);
    return { name, ok: false as const, ms: Date.now() - started, error: e instanceof Error ? e.message : String(e) };
  }
}
