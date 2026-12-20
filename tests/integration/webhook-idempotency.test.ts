import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "~/lib/db.server";
import { createOnlineBooking, expirePendingBookings } from "~/modules/bookings/bookings.server";
import { handleProviderNotification, startBookingPayment } from "~/modules/payments/payments.server";
import { buildMockNotification, getProviderByName } from "~/services/payment.server";
import { futureSlot, HAS_TEST_DB, makeTenant, makeUser, resetDb } from "./helpers";

describe.skipIf(!HAS_TEST_DB)("webhook pembayaran (provider MOCK, butuh PostgreSQL test)", () => {
  let t: Awaited<ReturnType<typeof makeTenant>>;
  const mock = () => getProviderByName("MOCK")!;
  beforeAll(async () => { await resetDb(); t = await makeTenant({ price: 150_000, paymentMode: "FULL" }); });
  afterAll(async () => { await db.$disconnect(); });

  async function pendingBooking(hhmm: string) {
    const user = await makeUser("payer");
    const booking = await createOnlineBooking({ businessId: t.business.id, branchId: t.branch.id, serviceId: t.serviceId, staffId: t.staff[0]!.id, startsAt: futureSlot(hhmm), partySize: 1 }, user);
    const { paymentId } = await startBookingPayment(user.id, booking.id);
    const payment = await db.payment.findUniqueOrThrow({ where: { id: paymentId } });
    return { user, booking, payment };
  }

  it("booking berbayar dimulai PENDING dan dikonfirmasi setelah settlement", async () => {
    const { booking, payment } = await pendingBooking("09:00");
    expect(booking.status).toBe("PENDING");
    const res = await handleProviderNotification(mock(), buildMockNotification(payment.providerOrderId, payment.amount, "settlement"));
    expect(res.status).toBe(200);
    const after = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.status).toBe("CONFIRMED");
    expect(after.paidAmount).toBe(150_000);
    expect(after.paymentStatus).toBe("PAID");
  });

  it("webhook yang sama dikirim berulang → dampak hanya sekali (idempoten)", async () => {
    const { booking, payment } = await pendingBooking("11:00");
    const payload = buildMockNotification(payment.providerOrderId, payment.amount, "settlement");
    const replies = await Promise.all(Array.from({ length: 6 }, () => handleProviderNotification(mock(), payload)));
    expect(replies.every((r) => r.status === 200)).toBe(true);
    const after = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.paidAmount).toBe(150_000); // bukan 6×
    expect(await db.paymentTransaction.count({ where: { paymentId: payment.id } })).toBe(1);
    expect(await db.payment.count({ where: { bookingId: booking.id, status: "PAID" } })).toBe(1);
  });

  it("tanda tangan salah ditolak 401 dan tidak mengubah apa pun", async () => {
    const { booking, payment } = await pendingBooking("13:00");
    const payload = { ...buildMockNotification(payment.providerOrderId, payment.amount, "settlement"), signature_key: "palsu" };
    const res = await handleProviderNotification(mock(), payload);
    expect(res.status).toBe(401);
    expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).paidAmount).toBe(0);
  });

  it("nominal tidak cocok ditolak", async () => {
    const { booking, payment } = await pendingBooking("14:00");
    const res = await handleProviderNotification(mock(), buildMockNotification(payment.providerOrderId, payment.amount - 50_000, "settlement"));
    expect(res.status).not.toBe(200);
    expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).paidAmount).toBe(0);
  });

  it("pembayaran terlambat pada booking yang sudah kedaluwarsa → tidak dikonfirmasi & otomatis di-refund", async () => {
    const { booking, payment } = await pendingBooking("15:00");
    await db.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    expect(await expirePendingBookings()).toBeGreaterThanOrEqual(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("EXPIRED");

    const res = await handleProviderNotification(mock(), buildMockNotification(payment.providerOrderId, payment.amount, "settlement"));
    expect(res.status).toBe(200);
    const after = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.status).toBe("EXPIRED");
    const refunds = await db.refund.findMany({ where: { bookingId: booking.id } });
    expect(refunds.reduce((a, r) => a + r.amount, 0)).toBe(payment.amount);
  });

  it("booking kedaluwarsa melepaskan slot untuk pelanggan lain", async () => {
    const slot = futureSlot("16:00");
    const [a, b] = await Promise.all([makeUser("a"), makeUser("b")]);
    const input = { businessId: t.business.id, branchId: t.branch.id, serviceId: t.serviceId, staffId: t.staff[0]!.id, startsAt: slot, partySize: 1 };
    const first = await createOnlineBooking(input, a);
    await db.booking.update({ where: { id: first.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    const second = await createOnlineBooking(input, b); // menyapu yang kedaluwarsa lalu mengambil slot
    expect(second.id).not.toBe(first.id);
    expect((await db.booking.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("EXPIRED");
  });
});
