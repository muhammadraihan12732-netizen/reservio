/**
 * Fixture test integrasi. Memerlukan PostgreSQL TEST (bukan database nyata):
 *   createdb reservio_test
 *   TEST_DATABASE_URL=postgresql://reservio:reservio@localhost:5432/reservio_test?schema=public npx prisma migrate deploy
 *   TEST_DATABASE_URL=... npm run db:constraints    (butuh DATABASE_URL yang sama)
 *   TEST_DATABASE_URL=... npm run test:integration
 */
import { DateTime } from "luxon";
import { db } from "~/lib/db.server";
import { hashPassword } from "~/lib/utils/crypto.server";
import { ensureCoreData } from "~/modules/auth/bootstrap.server";
import { createBusiness } from "~/modules/businesses/businesses.server";
import { saveService } from "~/modules/services/services.server";

export const HAS_TEST_DB = Boolean(process.env.TEST_DATABASE_URL);
export const TZ = "Asia/Jakarta";

/** Pengaman: TRUNCATE hanya boleh pada database yang namanya mengandung "test". */
export function assertTestDatabase() {
  const url = process.env.DATABASE_URL ?? "";
  const name = url.split("?")[0]!.split("/").pop() ?? "";
  if (!/test/i.test(name)) throw new Error(`Menolak menjalankan test integrasi pada database "${name}". Nama database harus mengandung "test".`);
}

export async function resetDb() {
  assertTestDatabase();
  const rows = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (rows.length) await db.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  await ensureCoreData();
}

let seq = 0;
export async function makeUser(label: string, role: "CUSTOMER" | "SUPER_ADMIN" | "STAFF" = "CUSTOMER") {
  const globalRole = await db.role.findUniqueOrThrow({ where: { key: role === "STAFF" ? "CUSTOMER" : role } });
  const email = `${label}-${++seq}@test.local`;
  const u = await db.user.create({
    data: { email, passwordHash: await hashPassword("Test-Password-123"), emailVerifiedAt: new Date(), globalRoleId: globalRole.id, profile: { create: { fullName: `User ${label}`, phone: "081234567890" } } },
  });
  return { id: u.id, email, fullName: `User ${label}`, phone: "081234567890" as string | null };
}

export type TenantOpts = { name?: string; price?: number; paymentMode?: "NONE" | "FULL" | "DEPOSIT"; durationMin?: number; bufferMin?: number; staffCount?: number };

export async function makeTenant(opts: TenantOpts = {}) {
  const owner = await makeUser("owner");
  const business = await createBusiness(owner.id, { name: opts.name ?? `Bisnis Uji ${++seq}`, timezone: TZ, city: "Surabaya", address: "Jl. Uji 1" });
  const branch = await db.businessBranch.findFirstOrThrow({ where: { businessId: business.id, isMain: true } });
  const serviceId = await saveService(business.id, owner.id, {
    name: "Layanan Uji", price: opts.price ?? 100_000, durationMin: opts.durationMin ?? 60, bufferMin: opts.bufferMin ?? 0, capacity: 1, maxPartySize: 1, requiresStaff: true,
    paymentMode: opts.paymentMode ?? "NONE", depositType: "PERCENT", depositValue: opts.paymentMode === "DEPOSIT" ? 30 : 0, isActive: true, branchIds: [branch.id],
  });
  const role = await db.role.findUniqueOrThrow({ where: { key: "STAFF" } });
  const staff: { id: string; userId: string }[] = [];
  for (let i = 0; i < (opts.staffCount ?? 1); i++) {
    const u = await makeUser(`staff${i}`);
    await db.userBusinessMembership.create({ data: { userId: u.id, businessId: business.id, roleId: role.id } });
    const sp = await db.staffProfile.create({ data: { userId: u.id, businessId: business.id, branchId: branch.id, services: { create: [{ serviceId }] } } });
    await db.staffSchedule.createMany({ data: [1, 2, 3, 4, 5].map((d) => ({ staffId: sp.id, dayOfWeek: d, startTime: "09:00", endTime: "17:00" })) });
    staff.push({ id: sp.id, userId: u.id });
  }
  return { owner, business, branch, serviceId, staff };
}

/** Selasa depan (≥ 3 hari dari sekarang) pada jam tertentu zona WIB → Date. Hari kerja, di luar lead-time. */
export function futureSlot(hhmm = "10:00", weeksAhead = 0): Date {
  let d = DateTime.now().setZone(TZ).plus({ days: 3 }).startOf("day");
  while (d.weekday !== 2) d = d.plus({ days: 1 });
  d = d.plus({ weeks: weeksAhead });
  const [h, m] = hhmm.split(":").map(Number);
  return d.set({ hour: h, minute: m }).toJSDate();
}

export async function activeBookingCount(staffId: string, startsAt: Date) {
  return db.booking.count({ where: { staffId, startsAt, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] } } });
}
