import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "~/lib/db.server";
import { cancelBooking, createOnlineBooking, getBusinessBooking } from "~/modules/bookings/bookings.server";
import { listServices, requireService } from "~/modules/services/services.server";
import { listCustomers } from "~/modules/customers/customers.server";
import { getBusinessAnalytics, parseRange } from "~/modules/analytics/analytics.server";
import { futureSlot, HAS_TEST_DB, makeTenant, makeUser, resetDb } from "./helpers";

describe.skipIf(!HAS_TEST_DB)("isolasi antar tenant (butuh PostgreSQL test)", () => {
  let A: Awaited<ReturnType<typeof makeTenant>>, B: Awaited<ReturnType<typeof makeTenant>>;
  let bookingA: { id: string };
  beforeAll(async () => {
    await resetDb();
    A = await makeTenant({ name: "Tenant A" });
    B = await makeTenant({ name: "Tenant B" });
    const cust = await makeUser("cust");
    bookingA = await createOnlineBooking({ businessId: A.business.id, branchId: A.branch.id, serviceId: A.serviceId, staffId: A.staff[0]!.id, startsAt: futureSlot("10:00"), partySize: 1 }, cust);
  });
  afterAll(async () => { await db.$disconnect(); });

  it("bisnis B tidak dapat membaca booking bisnis A", async () => {
    expect(await getBusinessBooking(A.business.id, bookingA.id)).toBeTruthy();
    const leaked = await getBusinessBooking(B.business.id, bookingA.id).catch(() => null);
    expect(leaked).toBeFalsy();
  });

  it("bisnis B tidak dapat membatalkan booking bisnis A", async () => {
    await expect(cancelBooking(bookingA.id, { kind: "business", actorId: B.owner.id, businessId: B.business.id })).rejects.toThrow();
    expect((await db.booking.findUniqueOrThrow({ where: { id: bookingA.id } })).status).not.toBe("CANCELLED");
  });

  it("layanan bisnis A tidak muncul / tidak dapat diakses dari bisnis B", async () => {
    const list = await listServices(B.business.id);
    expect(list.map((s) => s.id)).not.toContain(A.serviceId);
    await expect(requireService(B.business.id, A.serviceId)).rejects.toThrow();
  });

  it("CRM & analitik hanya memuat data tenant sendiri", async () => {
    const crmB = await listCustomers(B.business.id, {});
    expect(JSON.stringify(crmB)).not.toContain("cust-");
    const range = parseRange({ preset: "90d" }, "Asia/Jakarta");
    const anB = await getBusinessAnalytics(B.business.id, "Asia/Jakarta", range);
    expect(anB.summary.total).toBe(0);
    const anA = await getBusinessAnalytics(A.business.id, "Asia/Jakarta", range);
    expect(anA.summary.total).toBeGreaterThanOrEqual(0);
  });

  it("pelanggan lain tidak dapat membatalkan booking milik orang lain", async () => {
    const stranger = await makeUser("stranger");
    await expect(cancelBooking(bookingA.id, { kind: "customer", userId: stranger.id })).rejects.toThrow();
  });
});
