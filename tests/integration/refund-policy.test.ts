import { DateTime } from "luxon";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "~/lib/db.server";
import { cancelBooking, createOnlineBooking } from "~/modules/bookings/bookings.server";
import { handleProviderNotification, startBookingPayment } from "~/modules/payments/payments.server";
import { buildMockNotification, getProviderByName } from "~/services/payment.server";
import { HAS_TEST_DB, makeTenant, makeUser, resetDb, TZ } from "./helpers";

/** Booking dibayar penuh lalu dimundurkan waktunya (langsung lewat DB) agar jarak jam ke jadwal sesuai skenario. */
describe.skipIf(!HAS_TEST_DB)("kebijakan refund tingkat (butuh PostgreSQL test)", () => {
  let t: Awaited<ReturnType<typeof makeTenant>>;
  beforeAll(async () => { await resetDb(); t = await makeTenant({ price: 200_000, paymentMode: "FULL", staffCount: 6 }); });
  afterAll(async () => { await db.$disconnect(); });

  let staffCursor = 0; // tiap skenario memakai staf berbeda agar waktu yang digeser tidak saling bertabrakan (constraint anti-overlap)
  async function paidBookingStartingInHours(hours: number, slotHHmm: string) {
    const user = await makeUser("refund");
    const staffId = t.staff[staffCursor++ % t.staff.length]!.id;
    // 1) buat booking pada slot valid jauh di depan, 2) bayar, 3) geser waktu mulai agar sisa jam sesuai skenario
    const far = DateTime.now().setZone(TZ).plus({ days: 10 }).startOf("day");
    const startsAt = far.plus({ days: (2 - far.weekday + 7) % 7 }).set({ hour: Number(slotHHmm.split(":")[0]), minute: 0 }).toJSDate(); // Selasa (hari kerja)
    const b = await createOnlineBooking({ businessId: t.business.id, branchId: t.branch.id, serviceId: t.serviceId, staffId, startsAt, partySize: 1 }, user);
    const { paymentId } = await startBookingPayment(user.id, b.id);
    const p = await db.payment.findUniqueOrThrow({ where: { id: paymentId } });
    await handleProviderNotification(getProviderByName("MOCK")!, buildMockNotification(p.providerOrderId, p.amount, "settlement"));
    const newStart = new Date(Date.now() + hours * 3_600_000);
    await db.booking.update({ where: { id: b.id }, data: { startsAt: newStart, endsAt: new Date(newStart.getTime() + 3_600_000), blockEndsAt: new Date(newStart.getTime() + 3_600_000) } });
    return { user, id: b.id };
  }
  const refunded = async (id: string) => (await db.refund.findMany({ where: { bookingId: id } })).reduce((a, r) => a + r.amount, 0);

  it(">48 jam sebelum jadwal → refund 100%", async () => {
    const { user, id } = await paidBookingStartingInHours(72, "10:00");
    await cancelBooking(id, { kind: "customer", userId: user.id });
    expect(await refunded(id)).toBe(200_000);
  });
  it("24–48 jam → refund 50%", async () => {
    const { user, id } = await paidBookingStartingInHours(30, "11:00");
    await cancelBooking(id, { kind: "customer", userId: user.id });
    expect(await refunded(id)).toBe(100_000);
  });
  it("di bawah jendela pembatalan → pelanggan tidak boleh membatalkan sendiri", async () => {
    const { user, id } = await paidBookingStartingInHours(1, "13:00");
    await expect(cancelBooking(id, { kind: "customer", userId: user.id })).rejects.toThrow();
    expect(await refunded(id)).toBe(0);
  });
  it("pembatalan oleh bisnis dapat menentukan persentase refund sendiri", async () => {
    const { id } = await paidBookingStartingInHours(5, "14:00");
    await cancelBooking(id, { kind: "business", actorId: t.owner.id, businessId: t.business.id, refundPercent: 100 }, "Staf berhalangan");
    expect(await refunded(id)).toBe(200_000);
  });
  it("membatalkan dua kali tidak menggandakan refund", async () => {
    const { user, id } = await paidBookingStartingInHours(72, "15:00");
    await cancelBooking(id, { kind: "customer", userId: user.id });
    await expect(cancelBooking(id, { kind: "customer", userId: user.id })).rejects.toThrow();
    expect(await refunded(id)).toBe(200_000);
  });
});
