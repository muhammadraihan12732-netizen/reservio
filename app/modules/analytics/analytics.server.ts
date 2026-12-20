/**
 * Analitik bisnis & platform. Semua query dibatasi `businessId` (tenant isolation).
 * Pendapatan = pembayaran PAID (non-langganan) − refund PROCESSED pada rentang `paidAt`/`processedAt`.
 */
import { DateTime } from "luxon";
import { db, Prisma } from "~/lib/db.server";

export type Range = { from: Date; to: Date; fromDate: string; toDate: string };

export function parseRange(params: { from?: string | null; to?: string | null; preset?: string | null }, tz: string): Range {
  const now = DateTime.now().setZone(tz);
  let from: DateTime;
  let to: DateTime;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (params.from && params.to && re.test(params.from) && re.test(params.to)) {
    from = DateTime.fromISO(params.from, { zone: tz }).startOf("day");
    to = DateTime.fromISO(params.to, { zone: tz }).endOf("day");
  } else {
    const days = params.preset === "7d" ? 7 : params.preset === "90d" ? 90 : params.preset === "365d" ? 365 : 30;
    to = now.endOf("day");
    from = now.minus({ days: days - 1 }).startOf("day");
  }
  if (!from.isValid || !to.isValid || to < from) {
    to = now.endOf("day");
    from = now.minus({ days: 29 }).startOf("day");
  }
  if (to.diff(from, "days").days > 400) from = to.minus({ days: 400 }).startOf("day");
  return { from: from.toJSDate(), to: to.toJSDate(), fromDate: from.toISODate()!, toDate: to.toISODate()! };
}

const num = (v: unknown) => Number(v ?? 0);

export async function getBusinessAnalytics(businessId: string, tz: string, range: Range) {
  const { from, to } = range;
  const bookingWhere: Prisma.BookingWhereInput = { businessId, startsAt: { gte: from, lte: to } };

  const [statusGroups, revenueAgg, refundAgg, revenueSeries, hourRows, serviceRows, branchRows, staffRows, retention, ratingAgg] = await Promise.all([
    db.booking.groupBy({ by: ["status"], where: bookingWhere, _count: true }),
    db.payment.aggregate({ where: { businessId, status: "PAID", type: { not: "SUBSCRIPTION" }, paidAt: { gte: from, lte: to } }, _sum: { amount: true }, _count: true }),
    db.refund.aggregate({ where: { booking: { businessId }, status: "PROCESSED", processedAt: { gte: from, lte: to } }, _sum: { amount: true } }),
    db.$queryRaw<{ day: Date; paid: bigint; refunded: bigint }[]>`
      WITH p AS (
        SELECT date_trunc('day', ("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date AS day, SUM("amount") AS paid
        FROM "payments" WHERE "businessId" = ${businessId}::uuid AND "status" = 'PAID' AND "type" <> 'SUBSCRIPTION' AND "paidAt" BETWEEN ${from} AND ${to} GROUP BY 1),
      r AS (
        SELECT date_trunc('day', (rf."processedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date AS day, SUM(rf."amount") AS refunded
        FROM "refunds" rf JOIN "bookings" b ON b."id" = rf."bookingId"
        WHERE b."businessId" = ${businessId}::uuid AND rf."status" = 'PROCESSED' AND rf."processedAt" BETWEEN ${from} AND ${to} GROUP BY 1)
      SELECT COALESCE(p.day, r.day) AS day, COALESCE(p.paid, 0) AS paid, COALESCE(r.refunded, 0) AS refunded
      FROM p FULL JOIN r ON p.day = r.day ORDER BY 1`,
    db.$queryRaw<{ hour: number; dow: number; count: bigint }[]>`
      SELECT EXTRACT(HOUR FROM ("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::int AS hour, EXTRACT(DOW FROM ("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::int AS dow, COUNT(*) AS count
      FROM "bookings" WHERE "businessId" = ${businessId}::uuid AND "startsAt" BETWEEN ${from} AND ${to} AND "status" IN ('CONFIRMED','CHECKED_IN','COMPLETED','PENDING')
      GROUP BY 1, 2`,
    db.$queryRaw<{ name: string; bookings: bigint; revenue: bigint }[]>`
      SELECT bi."name" AS name, COUNT(DISTINCT b."id") AS bookings, COALESCE(SUM(bi."unitPrice" * bi."quantity"), 0) AS revenue
      FROM "booking_items" bi JOIN "bookings" b ON b."id" = bi."bookingId"
      WHERE b."businessId" = ${businessId}::uuid AND b."startsAt" BETWEEN ${from} AND ${to} AND b."status" IN ('CONFIRMED','CHECKED_IN','COMPLETED')
      GROUP BY bi."name" ORDER BY bookings DESC, revenue DESC LIMIT 8`,
    db.$queryRaw<{ id: string; name: string; bookings: bigint; completed: bigint; cancelled: bigint; revenue: bigint }[]>`
      SELECT br."id" AS id, br."name" AS name, COUNT(b."id") AS bookings,
             COUNT(*) FILTER (WHERE b."status" = 'COMPLETED') AS completed,
             COUNT(*) FILTER (WHERE b."status" IN ('CANCELLED','EXPIRED')) AS cancelled,
             COALESCE(SUM(b."paidAmount" - b."refundedAmount") FILTER (WHERE b."status" IN ('CONFIRMED','CHECKED_IN','COMPLETED')), 0) AS revenue
      FROM "business_branches" br LEFT JOIN "bookings" b ON b."branchId" = br."id" AND b."startsAt" BETWEEN ${from} AND ${to}
      WHERE br."businessId" = ${businessId}::uuid AND br."deletedAt" IS NULL GROUP BY br."id", br."name" ORDER BY revenue DESC`,
    db.$queryRaw<{ id: string; name: string; bookings: bigint; completed: bigint; noshow: bigint; revenue: bigint; rating: number | null }[]>`
      SELECT sp."id" AS id, COALESCE(up."fullName", u."email") AS name, COUNT(b."id") AS bookings,
             COUNT(*) FILTER (WHERE b."status" = 'COMPLETED') AS completed,
             COUNT(*) FILTER (WHERE b."status" = 'NO_SHOW') AS noshow,
             COALESCE(SUM(b."paidAmount" - b."refundedAmount") FILTER (WHERE b."status" IN ('CONFIRMED','CHECKED_IN','COMPLETED')), 0) AS revenue,
             (SELECT AVG(rv."rating")::float FROM "reviews" rv JOIN "bookings" bb ON bb."id" = rv."bookingId" WHERE bb."staffId" = sp."id" AND rv."status" = 'PUBLISHED') AS rating
      FROM "staff_profiles" sp JOIN "users" u ON u."id" = sp."userId" LEFT JOIN "user_profiles" up ON up."userId" = u."id"
      LEFT JOIN "bookings" b ON b."staffId" = sp."id" AND b."startsAt" BETWEEN ${from} AND ${to}
      WHERE sp."businessId" = ${businessId}::uuid AND sp."deletedAt" IS NULL GROUP BY sp."id", up."fullName", u."email" ORDER BY completed DESC, bookings DESC`,
    db.$queryRaw<{ active: bigint; returning: bigint; new_customers: bigint }[]>`
      WITH in_range AS (
        SELECT "customerId", COUNT(*) AS n FROM "bookings"
        WHERE "businessId" = ${businessId}::uuid AND "startsAt" BETWEEN ${from} AND ${to} AND "status" IN ('CONFIRMED','CHECKED_IN','COMPLETED')
        GROUP BY "customerId")
      SELECT COUNT(*) AS active,
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "bookings" o WHERE o."customerId" = in_range."customerId" AND o."startsAt" < ${from} AND o."status" IN ('CONFIRMED','CHECKED_IN','COMPLETED')) OR n >= 2) AS returning,
             (SELECT COUNT(*) FROM "customers" c WHERE c."businessId" = ${businessId}::uuid AND c."createdAt" BETWEEN ${from} AND ${to}) AS new_customers
      FROM in_range`,
    db.review.aggregate({ where: { businessId, status: "PUBLISHED", createdAt: { gte: from, lte: to } }, _avg: { rating: true }, _count: true }),
  ]);

  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count])) as Record<string, number>;
  const total = statusGroups.reduce((a, g) => a + g._count, 0);
  const successful = byStatus.COMPLETED ?? 0;
  const cancelled = (byStatus.CANCELLED ?? 0) + (byStatus.EXPIRED ?? 0);
  const revenueGross = revenueAgg._sum.amount ?? 0;
  const refunded = refundAgg._sum.amount ?? 0;

  // isi hari kosong agar grafik kontinu
  const seriesMap = new Map(revenueSeries.map((r) => [DateTime.fromJSDate(r.day, { zone: "utc" }).toISODate()!, num(r.paid) - num(r.refunded)]));
  const days: { date: string; label: string; revenue: number }[] = [];
  const start = DateTime.fromJSDate(from).setZone(tz).startOf("day");
  const end = DateTime.fromJSDate(to).setZone(tz).startOf("day");
  for (let d = start; d <= end; d = d.plus({ days: 1 })) {
    const key = d.toISODate()!;
    days.push({ date: key, label: d.setLocale("id").toFormat("d LLL"), revenue: seriesMap.get(key) ?? 0 });
  }

  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${String(h).padStart(2, "0")}:00`, count: 0 }));
  const heat: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const r of hourRows) {
    hourly[r.hour]!.count += num(r.count);
    heat[r.dow]![r.hour] = num(r.count);
  }
  const ret = retention[0];
  const activeCustomers = num(ret?.active);
  const returning = num(ret?.returning);

  return {
    summary: {
      total, successful, cancelled, noShow: byStatus.NO_SHOW ?? 0, pending: byStatus.PENDING ?? 0, upcoming: (byStatus.CONFIRMED ?? 0) + (byStatus.CHECKED_IN ?? 0),
      cancellationRate: total ? Math.round((cancelled / total) * 1000) / 10 : 0,
      revenueGross, refunded, revenueNet: revenueGross - refunded, paymentCount: revenueAgg._count,
      avgOrderValue: revenueAgg._count ? Math.round(revenueGross / revenueAgg._count) : 0,
      avgRating: Math.round((ratingAgg._avg.rating ?? 0) * 10) / 10, reviewCount: ratingAgg._count,
    },
    statusBreakdown: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
    revenueSeries: days,
    popularHours: hourly.filter((h) => h.hour >= 5 && h.hour <= 23),
    heatmap: heat,
    popularServices: serviceRows.map((s) => ({ name: s.name, bookings: num(s.bookings), revenue: num(s.revenue) })),
    branches: branchRows.map((b) => ({ id: b.id, name: b.name, bookings: num(b.bookings), completed: num(b.completed), cancelled: num(b.cancelled), revenue: num(b.revenue) })),
    staff: staffRows.map((s) => ({ id: s.id, name: s.name, bookings: num(s.bookings), completed: num(s.completed), noShow: num(s.noshow), revenue: num(s.revenue), rating: s.rating ? Math.round(s.rating * 10) / 10 : null })),
    retention: { activeCustomers, returning, newCustomers: num(ret?.new_customers), retentionRate: activeCustomers ? Math.round((returning / activeCustomers) * 1000) / 10 : 0 },
  };
}

/** Ringkasan cepat untuk halaman Ringkasan dashboard bisnis. */
export async function getBusinessOverview(businessId: string, tz: string, onlyStaffId?: string | null) {
  const now = DateTime.now().setZone(tz);
  const dayStart = now.startOf("day").toJSDate();
  const dayEnd = now.endOf("day").toJSDate();
  const weekStart = now.minus({ days: 6 }).startOf("day").toJSDate();
  const staffFilter = onlyStaffId ? { staffId: onlyStaffId } : {};

  const [todayCount, pendingCount, todayList, upcoming, paymentsToday, last7, last7bookings, recentPayments, rating] = await Promise.all([
    db.booking.count({ where: { businessId, ...staffFilter, startsAt: { gte: dayStart, lte: dayEnd }, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN", "COMPLETED"] } } }),
    db.booking.count({ where: { businessId, ...staffFilter, status: "PENDING" } }),
    db.booking.findMany({
      where: { businessId, ...staffFilter, startsAt: { gte: dayStart, lte: dayEnd }, status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED", "PENDING"] } },
      orderBy: { startsAt: "asc" }, take: 8,
      include: { customer: { select: { name: true } }, items: { select: { name: true } }, staff: { select: { user: { select: { profile: { select: { fullName: true } } } } } } },
    }),
    db.booking.findMany({
      where: { businessId, ...staffFilter, startsAt: { gt: dayEnd }, status: { in: ["CONFIRMED", "PENDING"] } },
      orderBy: { startsAt: "asc" }, take: 5,
      include: { customer: { select: { name: true } }, items: { select: { name: true } } },
    }),
    onlyStaffId ? Promise.resolve({ _sum: { amount: 0 } }) : db.payment.aggregate({ where: { businessId, status: "PAID", type: { not: "SUBSCRIPTION" }, paidAt: { gte: dayStart, lte: dayEnd } }, _sum: { amount: true } }),
    onlyStaffId
      ? Promise.resolve([] as { day: Date; total: bigint }[])
      : db.$queryRaw<{ day: Date; total: bigint }[]>`
          SELECT date_trunc('day', ("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date AS day, SUM("amount") AS total FROM "payments"
          WHERE "businessId" = ${businessId}::uuid AND "status" = 'PAID' AND "type" <> 'SUBSCRIPTION' AND "paidAt" >= ${weekStart} GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<{ day: Date; total: bigint }[]>`
      SELECT date_trunc('day', ("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date AS day, COUNT(*) AS total FROM "bookings"
      WHERE "businessId" = ${businessId}::uuid ${onlyStaffId ? Prisma.sql`AND "staffId" = ${onlyStaffId}::uuid` : Prisma.empty} AND "startsAt" >= ${weekStart} AND "startsAt" <= ${dayEnd} AND "status" IN ('CONFIRMED','CHECKED_IN','COMPLETED','PENDING')
      GROUP BY 1 ORDER BY 1`,
    onlyStaffId
      ? Promise.resolve([])
      : db.payment.findMany({ where: { businessId, status: "PAID", type: { not: "SUBSCRIPTION" } }, orderBy: { paidAt: "desc" }, take: 5, include: { booking: { select: { id: true, reference: true, customer: { select: { name: true } }, items: { select: { name: true } } } } } }),
    db.business.findUnique({ where: { id: businessId }, select: { ratingAvg: true, ratingCount: true } }),
  ]);

  const revMap = new Map(last7.map((r) => [DateTime.fromJSDate(r.day, { zone: "utc" }).toISODate()!, num(r.total)]));
  const bkMap = new Map(last7bookings.map((r) => [DateTime.fromJSDate(r.day, { zone: "utc" }).toISODate()!, num(r.total)]));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = now.minus({ days: 6 - i });
    const key = d.toISODate()!;
    return { date: key, label: d.setLocale("id").toFormat("ccc d"), revenue: revMap.get(key) ?? 0, bookings: bkMap.get(key) ?? 0 };
  });
  return { todayCount, pendingCount, revenueToday: paymentsToday._sum.amount ?? 0, rating: rating?.ratingAvg ?? 0, ratingCount: rating?.ratingCount ?? 0, todayList, upcoming, week, recentPayments };
}

/** Okupansi hari ini (%) = menit terbooking / menit kerja staf. Perkiraan untuk tampilan ringkasan. */
export async function getTodayOccupancy(businessId: string, tz: string): Promise<number> {
  const now = DateTime.now().setZone(tz);
  const dow = now.weekday % 7;
  const dayStart = now.startOf("day").toJSDate();
  const dayEnd = now.endOf("day").toJSDate();
  const [staffSched, booked] = await Promise.all([
    db.staffSchedule.findMany({ where: { dayOfWeek: dow, staff: { businessId, isActive: true, deletedAt: null } }, select: { startTime: true, endTime: true, breakStart: true, breakEnd: true } }),
    db.booking.findMany({ where: { businessId, startsAt: { gte: dayStart, lte: dayEnd }, status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED", "PENDING"] } }, select: { startsAt: true, endsAt: true } }),
  ]);
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const capacity = staffSched.reduce((a, s) => a + (m(s.endTime) - m(s.startTime)) - (s.breakStart && s.breakEnd ? m(s.breakEnd) - m(s.breakStart) : 0), 0);
  if (capacity <= 0) return 0;
  const used = booked.reduce((a, b) => a + (b.endsAt.getTime() - b.startsAt.getTime()) / 60_000, 0);
  return Math.min(100, Math.round((used / capacity) * 100));
}

// ───────────────────────── Customer overview ─────────────────────────

export async function getCustomerOverview(userId: string) {
  const now = new Date();
  const [upcoming, completed, spent, pendingPay, unread, next] = await Promise.all([
    db.booking.count({ where: { userId, startsAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED"] } } }),
    db.booking.count({ where: { userId, status: "COMPLETED" } }),
    db.booking.aggregate({ where: { userId, status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } }, _sum: { paidAmount: true, refundedAmount: true } }),
    db.booking.count({ where: { userId, status: "PENDING", requiredPayment: { gt: 0 }, expiresAt: { gt: now } } }),
    db.notification.count({ where: { userId, readAt: null } }),
    db.booking.findMany({
      where: { userId, startsAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED"] } }, orderBy: { startsAt: "asc" }, take: 3,
      include: { business: { select: { name: true, slug: true } }, items: { select: { name: true } }, branch: { select: { name: true, address: true } } },
    }),
  ]);
  return { upcoming, completed, spent: (spent._sum.paidAmount ?? 0) - (spent._sum.refundedAmount ?? 0), pendingPay, unread, next };
}

// ───────────────────────── Platform (Super Admin) ─────────────────────────

export async function getPlatformAnalytics(range: Range) {
  const { from, to } = range;
  const [users, businesses, bookings, gmvAgg, subRevAgg, signups, topBusinesses, planDist, statusGroups, pendingRefunds, activeSessions] = await Promise.all([
    db.user.count({ where: { deletedAt: null } }),
    db.business.count({ where: { deletedAt: null } }),
    db.booking.count({ where: { createdAt: { gte: from, lte: to } } }),
    db.payment.aggregate({ where: { status: "PAID", type: { not: "SUBSCRIPTION" }, paidAt: { gte: from, lte: to } }, _sum: { amount: true } }),
    db.payment.aggregate({ where: { status: "PAID", type: "SUBSCRIPTION", paidAt: { gte: from, lte: to } }, _sum: { amount: true }, _count: true }),
    db.$queryRaw<{ day: Date; users: bigint; businesses: bigint }[]>`
      SELECT d::date AS day,
             (SELECT COUNT(*) FROM "users" u WHERE u."createdAt"::date = d::date) AS users,
             (SELECT COUNT(*) FROM "businesses" b WHERE b."createdAt"::date = d::date) AS businesses
      FROM generate_series(${from}::date, ${to}::date, interval '1 day') d ORDER BY 1`,
    db.$queryRaw<{ id: string; name: string; bookings: bigint; revenue: bigint }[]>`
      SELECT bz."id" AS id, bz."name" AS name, COUNT(b."id") AS bookings, COALESCE(SUM(b."paidAmount" - b."refundedAmount"), 0) AS revenue
      FROM "businesses" bz LEFT JOIN "bookings" b ON b."businessId" = bz."id" AND b."createdAt" BETWEEN ${from} AND ${to} AND b."status" IN ('CONFIRMED','CHECKED_IN','COMPLETED')
      WHERE bz."deletedAt" IS NULL GROUP BY bz."id", bz."name" ORDER BY revenue DESC LIMIT 8`,
    db.$queryRaw<{ plan: string; count: bigint }[]>`
      SELECT p."name" AS plan, COUNT(*) AS count FROM (
        SELECT DISTINCT ON ("businessId") "businessId", "planId" FROM "subscriptions" ORDER BY "businessId", "createdAt" DESC) s
      JOIN "subscription_plans" p ON p."id" = s."planId" GROUP BY p."name"`,
    db.booking.groupBy({ by: ["status"], where: { createdAt: { gte: from, lte: to } }, _count: true }),
    db.refund.count({ where: { status: "PENDING" } }),
    db.session.count({ where: { expiresAt: { gt: new Date() } } }),
  ]);
  return {
    totals: { users, businesses, bookings, gmv: gmvAgg._sum.amount ?? 0, subscriptionRevenue: subRevAgg._sum.amount ?? 0, subscriptionPayments: subRevAgg._count, pendingRefunds, activeSessions },
    signups: signups.map((s) => ({ date: DateTime.fromJSDate(s.day, { zone: "utc" }).setLocale("id").toFormat("d LLL"), users: num(s.users), businesses: num(s.businesses) })),
    topBusinesses: topBusinesses.map((b) => ({ id: b.id, name: b.name, bookings: num(b.bookings), revenue: num(b.revenue) })),
    planDistribution: planDist.map((p) => ({ plan: p.plan, count: num(p.count) })),
    statusBreakdown: statusGroups.map((g) => ({ status: g.status, count: g._count })),
  };
}
