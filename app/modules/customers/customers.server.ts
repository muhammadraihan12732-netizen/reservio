import { db, type Db, Prisma } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";

export class CustomerError extends Error {}

import type { Segment } from "~/lib/constants/customers";
export type { Segment } from "~/lib/constants/customers";

export function segmentOf(c: { isBlacklisted: boolean; completedBookings: number; totalSpent: number; lastBookingAt: Date | null }): Segment {
  if (c.isBlacklisted) return "blacklisted";
  const inactive = c.lastBookingAt && Date.now() - c.lastBookingAt.getTime() > 90 * 86_400_000;
  if (c.completedBookings >= 10 || c.totalSpent >= 2_000_000) return "vip";
  if (inactive) return "inactive";
  if (c.completedBookings >= 3) return "regular";
  return "new";
}

/** Cari atau buat catatan pelanggan untuk sebuah bisnis (dari akun, atau walk-in berdasar email/telepon). */
export async function upsertCustomer(
  client: Db,
  businessId: string,
  input: { userId?: string | null; name: string; email?: string | null; phone?: string | null },
) {
  if (input.userId) {
    const existing = await client.customer.findUnique({ where: { businessId_userId: { businessId, userId: input.userId } } });
    if (existing) {
      if (existing.deletedAt) await client.customer.update({ where: { id: existing.id }, data: { deletedAt: null } });
      return existing;
    }
    // Hubungkan dengan catatan walk-in yang email-nya sama, bila ada.
    if (input.email) {
      const walkIn = await client.customer.findFirst({ where: { businessId, userId: null, email: input.email, deletedAt: null } });
      if (walkIn) return client.customer.update({ where: { id: walkIn.id }, data: { userId: input.userId, name: walkIn.name || input.name, phone: walkIn.phone ?? input.phone } });
    }
    return client.customer.create({ data: { businessId, userId: input.userId, name: input.name, email: input.email, phone: input.phone } });
  }
  const email = input.email?.toLowerCase() || null;
  const found = await client.customer.findFirst({
    where: { businessId, deletedAt: null, OR: [...(email ? [{ email }] : []), ...(input.phone ? [{ phone: input.phone }] : [])] },
  });
  if (found) return found;
  return client.customer.create({ data: { businessId, name: input.name, email, phone: input.phone } });
}

export async function bumpCustomer(
  client: Db,
  customerId: string,
  delta: { total?: number; completed?: number; cancelled?: number; noShow?: number; spent?: number; points?: number; lastBookingAt?: Date },
) {
  await client.customer.update({
    where: { id: customerId },
    data: {
      ...(delta.total ? { totalBookings: { increment: delta.total } } : {}),
      ...(delta.completed ? { completedBookings: { increment: delta.completed } } : {}),
      ...(delta.cancelled ? { cancelledBookings: { increment: delta.cancelled } } : {}),
      ...(delta.noShow ? { noShowCount: { increment: delta.noShow } } : {}),
      ...(delta.spent ? { totalSpent: { increment: delta.spent } } : {}),
      ...(delta.points ? { loyaltyPoints: { increment: delta.points } } : {}),
      ...(delta.lastBookingAt ? { lastBookingAt: delta.lastBookingAt } : {}),
    },
  });
}

export async function listCustomers(businessId: string, opts: { q?: string; tag?: string; segment?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 20);
  const now = Date.now();
  const where: Prisma.CustomerWhereInput = { businessId, deletedAt: null };
  const and: Prisma.CustomerWhereInput[] = [];
  if (opts.q) and.push({ OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { email: { contains: opts.q, mode: "insensitive" } }, { phone: { contains: opts.q } }] });
  if (opts.tag) and.push({ tags: { has: opts.tag } });
  switch (opts.segment as Segment | undefined) {
    case "blacklisted": and.push({ isBlacklisted: true }); break;
    case "vip": and.push({ isBlacklisted: false, OR: [{ completedBookings: { gte: 10 } }, { totalSpent: { gte: 2_000_000 } }] }); break;
    case "inactive": and.push({ isBlacklisted: false, lastBookingAt: { lt: new Date(now - 90 * 86_400_000) }, completedBookings: { lt: 10 }, totalSpent: { lt: 2_000_000 } }); break;
    case "regular": and.push({ isBlacklisted: false, completedBookings: { gte: 3, lt: 10 }, totalSpent: { lt: 2_000_000 }, OR: [{ lastBookingAt: null }, { lastBookingAt: { gte: new Date(now - 90 * 86_400_000) } }] }); break;
    case "new": and.push({ isBlacklisted: false, completedBookings: { lt: 3 }, totalSpent: { lt: 2_000_000 }, OR: [{ lastBookingAt: null }, { lastBookingAt: { gte: new Date(now - 90 * 86_400_000) } }] }); break;
  }
  if (and.length) where.AND = and;

  const [items, total] = await Promise.all([
    db.customer.findMany({ where, orderBy: [{ lastBookingAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], skip, take }),
    db.customer.count({ where }),
  ]);
  return { items, pagination: pageMeta(page, pageSize, total) };
}

export async function allTags(businessId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ tag: string }[]>`SELECT DISTINCT unnest("tags") AS tag FROM "customers" WHERE "businessId" = ${businessId}::uuid AND "deletedAt" IS NULL ORDER BY 1`;
  return rows.map((r) => r.tag);
}

export async function getCustomerDetail(businessId: string, id: string) {
  const customer = await db.customer.findFirst({
    where: { id, businessId, deletedAt: null },
    include: {
      customerNotes: { orderBy: { createdAt: "desc" }, include: { author: { select: { profile: { select: { fullName: true } } } } }, take: 50 },
      bookings: { orderBy: { startsAt: "desc" }, take: 30, include: { items: { select: { name: true } }, branch: { select: { name: true } } } },
    },
  });
  if (!customer) throw new CustomerError("Pelanggan tidak ditemukan.");
  return customer;
}

export async function updateCustomer(businessId: string, actorId: string, id: string, v: { name: string; email?: string; phone?: string; tags: string[] }) {
  const tags = [...new Set(v.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  const res = await db.customer.updateMany({ where: { id, businessId, deletedAt: null }, data: { name: v.name, email: v.email?.toLowerCase() ?? null, phone: v.phone ?? null, tags } });
  if (res.count === 0) throw new CustomerError("Pelanggan tidak ditemukan.");
  await audit({ actorId, businessId, action: "customer.update", entity: "customer", entityId: id });
}

export async function addNote(businessId: string, authorId: string, customerId: string, body: string) {
  const c = await db.customer.findFirst({ where: { id: customerId, businessId, deletedAt: null }, select: { id: true } });
  if (!c) throw new CustomerError("Pelanggan tidak ditemukan.");
  await db.customerNote.create({ data: { customerId, authorId, body } });
}

export async function deleteNote(businessId: string, noteId: string) {
  const res = await db.customerNote.deleteMany({ where: { id: noteId, customer: { businessId } } });
  if (res.count === 0) throw new CustomerError("Catatan tidak ditemukan.");
}

export async function setBlacklist(businessId: string, actorId: string, id: string, blacklisted: boolean, reason?: string) {
  const res = await db.customer.updateMany({
    where: { id, businessId, deletedAt: null },
    data: { isBlacklisted: blacklisted, blacklistReason: blacklisted ? reason ?? "Tanpa alasan" : null },
  });
  if (res.count === 0) throw new CustomerError("Pelanggan tidak ditemukan.");
  await audit({ actorId, businessId, action: blacklisted ? "customer.blacklist" : "customer.unblacklist", entity: "customer", entityId: id, metadata: { reason } });
}

export async function createWalkInCustomer(businessId: string, actorId: string, v: { name: string; email?: string; phone?: string }) {
  const c = await upsertCustomer(db, businessId, { name: v.name, email: v.email, phone: v.phone });
  await audit({ actorId, businessId, action: "customer.create", entity: "customer", entityId: c.id });
  return c;
}
