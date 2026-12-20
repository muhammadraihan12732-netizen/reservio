import { DateTime } from "luxon";
import { db, transaction, isUniqueViolation, type Db, Prisma } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { slugify } from "~/lib/utils/format";
import { randomToken } from "~/lib/utils/crypto.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";
import { localDayBounds } from "~/lib/utils/time";
import { startTrial } from "~/modules/subscriptions/subscriptions.server";

export class BusinessError extends Error {}

export const DEFAULT_HOURS = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
  dayOfWeek: d,
  openTime: "09:00",
  closeTime: d === 6 ? "15:00" : "18:00",
  isClosed: d === 0,
}));

export type RefundTier = { hoursBefore: number; percent: number };

async function uniqueSlug(client: Db, name: string) {
  const base = slugify(name) || "bisnis";
  let slug = base;
  for (let i = 0; i < 5; i++) {
    const exists = await client.business.findUnique({ where: { slug }, select: { id: true } });
    if (!exists) return slug;
    slug = `${base}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createBusiness(
  ownerId: string,
  input: { name: string; categoryId?: string; description?: string; phone?: string; email?: string; city?: string; address?: string; timezone: string },
  request?: Request,
) {
  const allow = await db.platformSetting.findUnique({ where: { key: "allowBusinessRegistration" } });
  if (allow && allow.value === false) throw new BusinessError("Pendaftaran bisnis baru sedang ditutup.");
  const ownerRole = await db.role.findUnique({ where: { key: "BUSINESS_OWNER" } });
  if (!ownerRole) throw new Error("Role BUSINESS_OWNER belum ada. Jalankan `npm run db:bootstrap`.");

  const owned = await db.business.count({ where: { ownerId, deletedAt: null } });
  if (owned >= 10) throw new BusinessError("Batas maksimal 10 bisnis per akun.");

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const business = await transaction(async (tx) => {
        const slug = await uniqueSlug(tx, input.name);
        const b = await tx.business.create({
          data: {
            ownerId,
            name: input.name,
            slug,
            categoryId: input.categoryId,
            description: input.description,
            phone: input.phone,
            email: input.email,
            timezone: input.timezone,
            status: "ACTIVE",
            settings: { create: {} },
            memberships: { create: { userId: ownerId, roleId: ownerRole.id } },
            branches: {
              create: {
                name: "Cabang Utama",
                address: input.address,
                city: input.city,
                phone: input.phone,
                timezone: input.timezone,
                isMain: true,
                hours: { create: DEFAULT_HOURS },
              },
            },
          },
        });
        await startTrial(tx, b.id);
        return b;
      });
      await audit({ actorId: ownerId, businessId: business.id, action: "business.create", entity: "business", entityId: business.id, request });
      return business;
    } catch (e) {
      if (isUniqueViolation(e, "slug") && attempt < 2) continue;
      throw e;
    }
  }
  throw new BusinessError("Gagal membuat bisnis. Coba lagi.");
}

export function getBusiness(businessId: string) {
  return db.business.findFirst({ where: { id: businessId, deletedAt: null }, include: { category: true } });
}

export async function updateBusiness(
  businessId: string,
  actorId: string,
  input: { name: string; categoryId?: string; description?: string; phone?: string; email?: string; website?: string; timezone: string },
) {
  await db.business.update({
    where: { id: businessId },
    data: {
      name: input.name,
      categoryId: input.categoryId ?? null,
      description: input.description ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      website: input.website ?? null,
      timezone: input.timezone,
    },
  });
  await audit({ actorId, businessId, action: "business.update", entity: "business", entityId: businessId });
}

export function setBusinessImage(businessId: string, kind: "logo" | "cover", url: string) {
  return db.business.update({ where: { id: businessId }, data: kind === "logo" ? { logoUrl: url } : { coverUrl: url } });
}

export function listCategories() {
  return db.businessCategory.findMany({ orderBy: { sortOrder: "asc" } });
}

// ───────────────────────── Pengaturan ─────────────────────────

export async function getSettings(businessId: string) {
  return db.businessSetting.upsert({ where: { businessId }, update: {}, create: { businessId } });
}

export function parseRefundTiers(json: Prisma.JsonValue): RefundTier[] {
  if (!Array.isArray(json)) return [];
  return (json as { hoursBefore?: number; percent?: number }[])
    .map((t) => ({ hoursBefore: Number(t.hoursBefore ?? 0), percent: Number(t.percent ?? 0) }))
    .sort((a, b) => b.hoursBefore - a.hoursBefore);
}

export async function updateSettings(
  businessId: string,
  actorId: string,
  v: {
    slotIntervalMin: number; minNoticeMin: number; maxAdvanceDays: number; bookingExpiryMin: number; autoConfirm: boolean;
    cancellationWindowHours: number; rescheduleWindowHours: number; maxReschedules: number;
    tier1Hours: number; tier1Percent: number; tier2Hours: number; tier2Percent: number; tier3Percent: number;
    reminderHoursBefore: number; checkinOpensMinBefore: number; policyText?: string;
    notifyWhatsapp: boolean; loyaltyEnabled: boolean; loyaltyPointsPer10k: number;
  },
) {
  const refundTiers: RefundTier[] = [
    { hoursBefore: v.tier1Hours, percent: v.tier1Percent },
    { hoursBefore: v.tier2Hours, percent: v.tier2Percent },
    { hoursBefore: 0, percent: v.tier3Percent },
  ];
  const data = {
    slotIntervalMin: v.slotIntervalMin,
    minNoticeMin: v.minNoticeMin,
    maxAdvanceDays: v.maxAdvanceDays,
    bookingExpiryMin: v.bookingExpiryMin,
    autoConfirm: v.autoConfirm,
    cancellationWindowHours: v.cancellationWindowHours,
    rescheduleWindowHours: v.rescheduleWindowHours,
    maxReschedules: v.maxReschedules,
    refundTiers: refundTiers as unknown as Prisma.InputJsonValue,
    reminderHoursBefore: v.reminderHoursBefore,
    checkinOpensMinBefore: v.checkinOpensMinBefore,
    policyText: v.policyText ?? null,
    notifyWhatsapp: v.notifyWhatsapp,
    loyaltyEnabled: v.loyaltyEnabled,
    loyaltyPointsPer10k: v.loyaltyPointsPer10k,
  };
  await db.businessSetting.upsert({ where: { businessId }, update: data, create: { businessId, ...data } });
  await audit({ actorId, businessId, action: "business.settings_update", entity: "business_setting", entityId: businessId });
}

// ───────────────────────── Libur ─────────────────────────

export function listHolidays(businessId: string) {
  return db.blockedSlot.findMany({
    where: { businessId, type: "HOLIDAY", endsAt: { gte: new Date() } },
    orderBy: { startsAt: "asc" },
    include: { branch: { select: { name: true } } },
  });
}

export async function addHoliday(businessId: string, actorId: string, timezone: string, v: { date: string; endDate?: string; branchId?: string; reason?: string }) {
  if (v.branchId) {
    const ok = await db.businessBranch.findFirst({ where: { id: v.branchId, businessId, deletedAt: null }, select: { id: true } });
    if (!ok) throw new BusinessError("Cabang tidak ditemukan.");
  }
  const start = localDayBounds(v.date, timezone).start;
  const end = localDayBounds(v.endDate ?? v.date, timezone).end;
  if (end <= start) throw new BusinessError("Tanggal akhir harus setelah tanggal mulai.");
  await db.blockedSlot.create({
    data: { businessId, branchId: v.branchId ?? null, type: "HOLIDAY", startsAt: new Date(start), endsAt: new Date(end), reason: v.reason, createdBy: actorId },
  });
  await audit({ actorId, businessId, action: "holiday.create", entity: "blocked_slot", metadata: { date: v.date } });
}

export async function removeBlocked(businessId: string, id: string, actorId: string) {
  const res = await db.blockedSlot.deleteMany({ where: { id, businessId } });
  if (res.count === 0) throw new BusinessError("Data tidak ditemukan.");
  await audit({ actorId, businessId, action: "blocked_slot.delete", entity: "blocked_slot", entityId: id });
}

// ───────────────────────── Publik ─────────────────────────

export async function searchBusinesses(opts: { q?: string; categoryId?: string; city?: string; sort?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 12);
  const where: Prisma.BusinessWhereInput = {
    status: "ACTIVE",
    deletedAt: null,
    services: { some: { isActive: true, deletedAt: null } },
    ...(opts.categoryId ? { categoryId: opts.categoryId } : {}),
    ...(opts.city ? { branches: { some: { city: { contains: opts.city, mode: "insensitive" }, deletedAt: null } } } : {}),
    ...(opts.q
      ? {
          OR: [
            { name: { contains: opts.q, mode: "insensitive" } },
            { description: { contains: opts.q, mode: "insensitive" } },
            { services: { some: { name: { contains: opts.q, mode: "insensitive" }, isActive: true, deletedAt: null } } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.BusinessOrderByWithRelationInput[] =
    opts.sort === "rating" ? [{ ratingAvg: "desc" }, { ratingCount: "desc" }] : opts.sort === "newest" ? [{ createdAt: "desc" }] : [{ ratingCount: "desc" }, { createdAt: "desc" }];

  const [items, total] = await Promise.all([
    db.business.findMany({
      where,
      orderBy,
      skip,
      take,
      select: {
        id: true, name: true, slug: true, description: true, logoUrl: true, coverUrl: true, ratingAvg: true, ratingCount: true,
        category: { select: { name: true } },
        branches: { where: { deletedAt: null, isActive: true }, select: { city: true }, take: 3 },
      },
    }),
    db.business.count({ where }),
  ]);

  const mins = items.length
    ? await db.service.groupBy({
        by: ["businessId"],
        where: { businessId: { in: items.map((i) => i.id) }, isActive: true, deletedAt: null },
        _min: { price: true },
      })
    : [];
  const minMap = new Map(mins.map((m) => [m.businessId, m._min.price ?? 0]));
  return {
    items: items.map((b) => ({ ...b, startingPrice: minMap.get(b.id) ?? 0, cities: [...new Set(b.branches.map((x) => x.city).filter(Boolean))] as string[] })),
    pagination: pageMeta(page, pageSize, total),
  };
}

export async function getPublicBusiness(slug: string) {
  const business = await db.business.findFirst({
    where: { slug, status: "ACTIVE", deletedAt: null },
    include: {
      category: true,
      settings: true,
      branches: { where: { deletedAt: null, isActive: true }, include: { hours: { orderBy: { dayOfWeek: "asc" } } }, orderBy: [{ isMain: "desc" }, { name: "asc" }] },
      serviceCategories: { orderBy: { sortOrder: "asc" } },
      services: { where: { isActive: true, deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { branchLinks: { select: { branchId: true } } } },
    },
  });
  if (!business) return null;
  const reviews = await db.review.findMany({
    where: { businessId: business.id, status: "PUBLISHED" },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { user: { select: { profile: { select: { fullName: true, avatarUrl: true } } } } },
  });
  return { business, reviews };
}

// ───────────────────────── Admin ─────────────────────────

export async function listAllBusinesses(opts: { q?: string; status?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 20);
  const where: Prisma.BusinessWhereInput = {
    deletedAt: null,
    ...(opts.status && ["PENDING", "ACTIVE", "SUSPENDED"].includes(opts.status) ? { status: opts.status as "ACTIVE" } : {}),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { slug: { contains: opts.q, mode: "insensitive" } }] } : {}),
  };
  const [items, total] = await Promise.all([
    db.business.findMany({
      where, orderBy: { createdAt: "desc" }, skip, take,
      include: {
        owner: { select: { email: true, profile: { select: { fullName: true } } } },
        branches: { select: { city: true }, orderBy: [{ isMain: "desc" }, { createdAt: "asc" }], take: 1 },
        subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: { select: { name: true } } } },
        _count: { select: { bookings: true, branches: true } },
      },
    }),
    db.business.count({ where }),
  ]);
  return { items, pagination: pageMeta(page, pageSize, total) };
}

export async function setBusinessStatus(actorId: string, businessId: string, status: "ACTIVE" | "SUSPENDED") {
  await db.business.update({ where: { id: businessId }, data: { status } });
  await audit({ actorId, businessId, action: `business.${status === "ACTIVE" ? "activate" : "suspend"}`, entity: "business", entityId: businessId });
}

export function startOfMonth(tz: string) {
  return DateTime.now().setZone(tz).startOf("month").toJSDate();
}
