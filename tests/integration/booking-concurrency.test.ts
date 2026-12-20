import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "~/lib/db.server";
import { createOnlineBooking, SlotTakenError } from "~/modules/bookings/bookings.server";
import { activeBookingCount, futureSlot, HAS_TEST_DB, makeTenant, makeUser, resetDb } from "./helpers";

describe.skipIf(!HAS_TEST_DB)("anti double-booking (butuh PostgreSQL test)", () => {
  let t: Awaited<ReturnType<typeof makeTenant>>;
  beforeAll(async () => { await resetDb(); t = await makeTenant({ bufferMin: 10 }); });
  afterAll(async () => { await db.$disconnect(); });

  const input = (startsAt: Date) => ({ businessId: t.business.id, branchId: t.branch.id, serviceId: t.serviceId, staffId: t.staff[0]!.id, startsAt, partySize: 1 });

  it("12 pelanggan memesan slot yang sama bersamaan → tepat 1 berhasil", async () => {
    const slot = futureSlot("10:00");
    const users = await Promise.all(Array.from({ length: 12 }, (_, i) => makeUser(`cust${i}`)));
    const results = await Promise.allSettled(users.map((u) => createOnlineBooking(input(slot), u)));
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(11);
    for (const r of rejected) expect(r.reason).toBeInstanceOf(SlotTakenError);
    expect(await activeBookingCount(t.staff[0]!.id, slot)).toBe(1);
  });

  it("slot yang tumpang tindih sebagian ditolak, slot setelah buffer diterima", async () => {
    const u = await makeUser("overlap");
    // 10:00–11:00 sudah terisi (+10 menit buffer → blok sampai 11:10)
    await expect(createOnlineBooking(input(futureSlot("10:30")), u)).rejects.toBeInstanceOf(SlotTakenError);
    await expect(createOnlineBooking(input(futureSlot("11:00")), u)).rejects.toBeInstanceOf(SlotTakenError);
    const after = await createOnlineBooking(input(futureSlot("11:10")), u);
    expect(after.status === "CONFIRMED" || after.status === "PENDING").toBe(true);
  });

  it("constraint database menolak insert langsung yang bertabrakan (lapisan terakhir)", async () => {
    const slot = futureSlot("10:00");
    const existing = await db.booking.findFirstOrThrow({ where: { staffId: t.staff[0]!.id, startsAt: slot, status: { in: ["PENDING", "CONFIRMED"] } } });
    await expect(
      db.booking.create({
        data: {
          reference: "RSV-DUPTEST1", qrToken: "dup-test-token-1", businessId: t.business.id, branchId: t.branch.id, customerId: existing.customerId, staffId: t.staff[0]!.id,
          startsAt: slot, endsAt: new Date(slot.getTime() + 60 * 60_000), blockEndsAt: new Date(slot.getTime() + 70 * 60_000), subtotalAmount: 1, totalAmount: 1,
        },
      }),
    ).rejects.toThrow();
  });

  it("jadwal staf berbeda pada jam yang sama tidak saling mengunci", async () => {
    const t2 = await makeTenant({ staffCount: 2 });
    const slot = futureSlot("14:00");
    const [a, b] = await Promise.all([makeUser("a"), makeUser("b")]);
    const mk = (staffId: string) => ({ businessId: t2.business.id, branchId: t2.branch.id, serviceId: t2.serviceId, staffId, startsAt: slot, partySize: 1 });
    const res = await Promise.allSettled([createOnlineBooking(mk(t2.staff[0]!.id), a), createOnlineBooking(mk(t2.staff[1]!.id), b)]);
    expect(res.every((r) => r.status === "fulfilled")).toBe(true);
  });
});
