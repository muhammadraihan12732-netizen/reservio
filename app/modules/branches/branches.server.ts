import { db, transaction } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { assertWithinLimit } from "~/modules/subscriptions/subscriptions.server";
import { DEFAULT_HOURS } from "~/modules/businesses/businesses.server";

export class BranchError extends Error {}

export function listBranches(businessId: string) {
  return db.businessBranch.findMany({
    where: { businessId, deletedAt: null },
    orderBy: [{ isMain: "desc" }, { name: "asc" }],
    include: { hours: { orderBy: { dayOfWeek: "asc" } }, _count: { select: { resources: true, bookings: true } } },
  });
}

export async function requireBranch(businessId: string, branchId: string) {
  const branch = await db.businessBranch.findFirst({ where: { id: branchId, businessId, deletedAt: null } });
  if (!branch) throw new BranchError("Cabang tidak ditemukan.");
  return branch;
}

type BranchInput = { name: string; address?: string; city?: string; phone?: string; latitude?: number; longitude?: number; timezone: string; isActive: boolean };

export async function createBranch(businessId: string, actorId: string, input: BranchInput) {
  await assertWithinLimit(businessId, "branches");
  const branch = await db.businessBranch.create({
    data: {
      businessId,
      name: input.name,
      address: input.address,
      city: input.city,
      phone: input.phone,
      latitude: input.latitude,
      longitude: input.longitude,
      timezone: input.timezone,
      isActive: input.isActive,
      hours: { create: DEFAULT_HOURS },
    },
  });
  await audit({ actorId, businessId, action: "branch.create", entity: "branch", entityId: branch.id });
  return branch;
}

export async function updateBranch(businessId: string, actorId: string, id: string, input: BranchInput) {
  await requireBranch(businessId, id);
  await db.businessBranch.update({
    where: { id },
    data: {
      name: input.name,
      address: input.address ?? null,
      city: input.city ?? null,
      phone: input.phone ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      timezone: input.timezone,
      isActive: input.isActive,
    },
  });
  await audit({ actorId, businessId, action: "branch.update", entity: "branch", entityId: id });
}

export async function deleteBranch(businessId: string, actorId: string, id: string) {
  const branch = await requireBranch(businessId, id);
  const count = await db.businessBranch.count({ where: { businessId, deletedAt: null } });
  if (count <= 1) throw new BranchError("Bisnis harus memiliki minimal satu cabang.");
  const upcoming = await db.booking.count({
    where: { branchId: id, businessId, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] }, startsAt: { gte: new Date() } },
  });
  if (upcoming > 0) throw new BranchError(`Masih ada ${upcoming} booking aktif di cabang ini. Batalkan/selesaikan terlebih dahulu.`);
  await transaction(async (tx) => {
    await tx.businessBranch.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, isMain: false } });
    if (branch.isMain) {
      const next = await tx.businessBranch.findFirst({ where: { businessId, deletedAt: null, id: { not: id } }, orderBy: { createdAt: "asc" } });
      if (next) await tx.businessBranch.update({ where: { id: next.id }, data: { isMain: true } });
    }
  });
  await audit({ actorId, businessId, action: "branch.delete", entity: "branch", entityId: id });
}

export async function saveHours(
  businessId: string,
  actorId: string,
  branchId: string,
  raw: Record<string, unknown>,
) {
  await requireBranch(businessId, branchId);
  const rows = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    branchId,
    dayOfWeek: d,
    openTime: String(raw[`open_${d}`] ?? "09:00"),
    closeTime: String(raw[`close_${d}`] ?? "17:00"),
    isClosed: raw[`closed_${d}`] === "on",
  }));
  await transaction(async (tx) => {
    await tx.businessHour.deleteMany({ where: { branchId } });
    await tx.businessHour.createMany({ data: rows });
  });
  await audit({ actorId, businessId, action: "branch.hours_update", entity: "branch", entityId: branchId });
}
