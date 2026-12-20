import { db, transaction } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { assertWithinLimit } from "~/modules/subscriptions/subscriptions.server";

export class ServiceError extends Error {}

export function listServiceCategories(businessId: string) {
  return db.serviceCategory.findMany({ where: { businessId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { services: true } } } });
}

export async function saveServiceCategory(businessId: string, actorId: string, input: { id?: string; name: string }) {
  if (input.id) {
    const res = await db.serviceCategory.updateMany({ where: { id: input.id, businessId }, data: { name: input.name } });
    if (res.count === 0) throw new ServiceError("Kategori tidak ditemukan.");
  } else {
    const dup = await db.serviceCategory.findFirst({ where: { businessId, name: { equals: input.name, mode: "insensitive" } } });
    if (dup) throw new ServiceError("Kategori dengan nama itu sudah ada.");
    await db.serviceCategory.create({ data: { businessId, name: input.name } });
  }
  await audit({ actorId, businessId, action: "service_category.save", entity: "service_category", entityId: input.id });
}

export async function deleteServiceCategory(businessId: string, actorId: string, id: string) {
  const res = await db.serviceCategory.deleteMany({ where: { id, businessId } });
  if (res.count === 0) throw new ServiceError("Kategori tidak ditemukan.");
  await audit({ actorId, businessId, action: "service_category.delete", entity: "service_category", entityId: id });
}

export function listServices(businessId: string, opts: { q?: string; includeInactive?: boolean } = {}) {
  return db.service.findMany({
    where: {
      businessId,
      deletedAt: null,
      ...(opts.includeInactive === false ? { isActive: true } : {}),
      ...(opts.q ? { name: { contains: opts.q, mode: "insensitive" } } : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { category: { select: { name: true } }, branchLinks: { select: { branchId: true } }, _count: { select: { staffLinks: true, bookingItems: true } } },
  });
}

export async function requireService(businessId: string, id: string) {
  const s = await db.service.findFirst({ where: { id, businessId, deletedAt: null } });
  if (!s) throw new ServiceError("Layanan tidak ditemukan.");
  return s;
}

type ServiceInput = {
  name: string; description?: string; categoryId?: string; price: number; discountPrice?: number; durationMin: number; bufferMin: number;
  capacity: number; maxPartySize: number; requiresStaff: boolean; resourceType?: string; paymentMode: "NONE" | "DEPOSIT" | "FULL";
  depositType: "FIXED" | "PERCENT"; depositValue: number; isActive: boolean; branchIds: string[];
};

async function validateRefs(businessId: string, input: ServiceInput) {
  if (input.categoryId) {
    const ok = await db.serviceCategory.findFirst({ where: { id: input.categoryId, businessId }, select: { id: true } });
    if (!ok) throw new ServiceError("Kategori tidak valid.");
  }
  if (input.branchIds.length) {
    const n = await db.businessBranch.count({ where: { id: { in: input.branchIds }, businessId, deletedAt: null } });
    if (n !== input.branchIds.length) throw new ServiceError("Salah satu cabang tidak valid.");
  }
}

export async function saveService(businessId: string, actorId: string, input: ServiceInput & { id?: string }) {
  await validateRefs(businessId, input);
  const data = {
    name: input.name,
    description: input.description ?? null,
    categoryId: input.categoryId ?? null,
    price: input.price,
    discountPrice: input.discountPrice ?? null,
    durationMin: input.durationMin,
    bufferMin: input.bufferMin,
    capacity: input.capacity,
    maxPartySize: input.maxPartySize,
    requiresStaff: input.requiresStaff,
    resourceType: input.resourceType ?? null,
    paymentMode: input.paymentMode,
    depositType: input.depositType,
    depositValue: input.paymentMode === "DEPOSIT" ? input.depositValue : 0,
    isActive: input.isActive,
  };

  if (input.id) {
    await requireService(businessId, input.id);
    await transaction(async (tx) => {
      await tx.service.update({ where: { id: input.id }, data });
      await tx.serviceBranch.deleteMany({ where: { serviceId: input.id } });
      if (input.branchIds.length) await tx.serviceBranch.createMany({ data: input.branchIds.map((branchId) => ({ serviceId: input.id!, branchId })) });
    });
    await audit({ actorId, businessId, action: "service.update", entity: "service", entityId: input.id });
    return input.id;
  }

  await assertWithinLimit(businessId, "services");
  const created = await transaction(async (tx) => {
    const s = await tx.service.create({ data: { ...data, businessId } });
    if (input.branchIds.length) await tx.serviceBranch.createMany({ data: input.branchIds.map((branchId) => ({ serviceId: s.id, branchId })) });
    return s;
  });
  await audit({ actorId, businessId, action: "service.create", entity: "service", entityId: created.id });
  return created.id;
}

export async function setServiceImage(businessId: string, id: string, url: string) {
  await requireService(businessId, id);
  await db.service.update({ where: { id }, data: { imageUrl: url } });
}

export async function deleteService(businessId: string, actorId: string, id: string) {
  await requireService(businessId, id);
  const upcoming = await db.booking.count({
    where: { businessId, items: { some: { serviceId: id } }, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] }, startsAt: { gte: new Date() } },
  });
  if (upcoming > 0) throw new ServiceError(`Masih ada ${upcoming} booking aktif untuk layanan ini. Nonaktifkan layanan sebagai gantinya.`);
  await db.service.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  await audit({ actorId, businessId, action: "service.delete", entity: "service", entityId: id });
}

export async function getPublicService(businessId: string, serviceId: string) {
  return db.service.findFirst({
    where: { id: serviceId, businessId, isActive: true, deletedAt: null },
    include: {
      branchLinks: { select: { branchId: true } },
      staffLinks: { where: { staff: { isActive: true, deletedAt: null } }, select: { staff: { select: { id: true, branchId: true, title: true, user: { select: { profile: { select: { fullName: true, avatarUrl: true } } } } } } } },
    },
  });
}

// ───────────────────────── Resource ─────────────────────────

export function listResources(businessId: string) {
  return db.resource.findMany({ where: { businessId, deletedAt: null }, orderBy: [{ type: "asc" }, { name: "asc" }], include: { branch: { select: { name: true } } } });
}

export async function saveResource(businessId: string, actorId: string, input: { id?: string; branchId: string; name: string; type: string; capacity: number; isActive: boolean }) {
  const branch = await db.businessBranch.findFirst({ where: { id: input.branchId, businessId, deletedAt: null }, select: { id: true } });
  if (!branch) throw new ServiceError("Cabang tidak valid.");
  const data = { branchId: input.branchId, name: input.name, type: input.type, capacity: input.capacity, isActive: input.isActive };
  if (input.id) {
    const res = await db.resource.updateMany({ where: { id: input.id, businessId, deletedAt: null }, data });
    if (res.count === 0) throw new ServiceError("Resource tidak ditemukan.");
  } else {
    await assertWithinLimit(businessId, "resources");
    await db.resource.create({ data: { ...data, businessId } });
  }
  await audit({ actorId, businessId, action: input.id ? "resource.update" : "resource.create", entity: "resource", entityId: input.id });
}

export async function deleteResource(businessId: string, actorId: string, id: string) {
  const upcoming = await db.bookingResource.count({
    where: { resourceId: id, resource: { businessId }, endsAt: { gte: new Date() }, booking: { status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] } } },
  });
  if (upcoming > 0) throw new ServiceError("Resource masih dipakai booking aktif.");
  const res = await db.resource.updateMany({ where: { id, businessId }, data: { deletedAt: new Date(), isActive: false } });
  if (res.count === 0) throw new ServiceError("Resource tidak ditemukan.");
  await audit({ actorId, businessId, action: "resource.delete", entity: "resource", entityId: id });
}
