import { db, transaction } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { audit } from "~/lib/audit.server";
import { randomToken, sha256 } from "~/lib/utils/crypto.server";
import { assertWithinLimit } from "~/modules/subscriptions/subscriptions.server";
import { notify } from "~/services/notification.server";
import { ROLE_DEFINITIONS, type RoleKey } from "~/lib/constants/permissions";

export class StaffError extends Error {}

export function listStaff(businessId: string) {
  return db.staffProfile.findMany({
    where: { businessId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: {
      user: { select: { email: true, profile: { select: { fullName: true, avatarUrl: true, phone: true } } } },
      branch: { select: { name: true } },
      services: { select: { serviceId: true } },
      _count: { select: { bookings: true } },
    },
  });
}

export async function listMembers(businessId: string) {
  return db.userBusinessMembership.findMany({ where: { businessId, isActive: true }, include: { role: { select: { key: true } } } });
}

export function listInvitations(businessId: string) {
  return db.staffInvitation.findMany({
    where: { businessId, acceptedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    include: { role: { select: { key: true, name: true } } },
  });
}

export async function requireStaff(businessId: string, id: string) {
  const s = await db.staffProfile.findFirst({ where: { id, businessId, deletedAt: null } });
  if (!s) throw new StaffError("Staf tidak ditemukan.");
  return s;
}

export async function inviteStaff(
  ctx: { businessId: string; businessName: string; actorId: string; actorName: string; actorRoleKey: string },
  input: { email: string; roleKey: "BUSINESS_ADMIN" | "MANAGER" | "STAFF"; title?: string; branchId?: string },
  request?: Request,
) {
  if (input.roleKey === "BUSINESS_ADMIN" && ctx.actorRoleKey !== "BUSINESS_OWNER") {
    throw new StaffError("Hanya pemilik bisnis yang dapat mengundang Admin.");
  }
  const role = await db.role.findUnique({ where: { key: input.roleKey } });
  if (!role) throw new StaffError("Role tidak valid.");
  if (input.branchId) {
    const ok = await db.businessBranch.findFirst({ where: { id: input.branchId, businessId: ctx.businessId, deletedAt: null }, select: { id: true } });
    if (!ok) throw new StaffError("Cabang tidak valid.");
  }
  const existingUser = await db.user.findFirst({ where: { email: input.email, deletedAt: null }, select: { id: true } });
  if (existingUser) {
    const member = await db.userBusinessMembership.findUnique({ where: { userId_businessId: { userId: existingUser.id, businessId: ctx.businessId } } });
    if (member?.isActive) throw new StaffError("Pengguna ini sudah menjadi anggota bisnis.");
  }
  await assertWithinLimit(ctx.businessId, "staff");

  await db.staffInvitation.updateMany({ where: { businessId: ctx.businessId, email: input.email, acceptedAt: null }, data: { expiresAt: new Date() } });
  const token = randomToken(32);
  const inv = await db.staffInvitation.create({
    data: {
      businessId: ctx.businessId,
      email: input.email,
      roleId: role.id,
      title: input.title,
      branchId: input.branchId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
      invitedBy: ctx.actorId,
    },
  });
  const url = `${env.APP_URL}/accept-invite?token=${token}`;
  await notify({
    templateKey: "staff_invitation",
    to: { email: input.email },
    userId: existingUser?.id,
    channels: ["EMAIL"],
    vars: { business: ctx.businessName, inviter: ctx.actorName, role: ROLE_DEFINITIONS[input.roleKey].name },
    ctaLabel: "Terima Undangan",
    ctaUrl: url,
  });
  if (env.isDev) console.info(`[dev] tautan undangan staf: ${url}`);
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "staff.invite", entity: "staff_invitation", entityId: inv.id, metadata: { email: input.email, role: input.roleKey }, request });
  return { invitation: inv, url };
}

export async function revokeInvitation(businessId: string, id: string) {
  const res = await db.staffInvitation.updateMany({ where: { id, businessId, acceptedAt: null }, data: { expiresAt: new Date() } });
  if (res.count === 0) throw new StaffError("Undangan tidak ditemukan.");
}

export async function updateStaff(
  ctx: { businessId: string; actorId: string; actorRoleKey: string },
  input: { id: string; title?: string; bio?: string; color: string; branchId?: string; isActive: boolean; roleKey?: RoleKey; serviceIds: string[] },
) {
  const staff = await requireStaff(ctx.businessId, input.id);
  if (input.branchId) {
    const ok = await db.businessBranch.findFirst({ where: { id: input.branchId, businessId: ctx.businessId, deletedAt: null }, select: { id: true } });
    if (!ok) throw new StaffError("Cabang tidak valid.");
  }
  if (input.serviceIds.length) {
    const n = await db.service.count({ where: { id: { in: input.serviceIds }, businessId: ctx.businessId, deletedAt: null } });
    if (n !== input.serviceIds.length) throw new StaffError("Salah satu layanan tidak valid.");
  }

  const membership = await db.userBusinessMembership.findUnique({
    where: { userId_businessId: { userId: staff.userId, businessId: ctx.businessId } },
    include: { role: true },
  });
  if (input.roleKey && membership && membership.role.key !== input.roleKey) {
    if (membership.role.key === "BUSINESS_OWNER") throw new StaffError("Role pemilik tidak dapat diubah.");
    if ((input.roleKey === "BUSINESS_ADMIN" || membership.role.key === "BUSINESS_ADMIN") && ctx.actorRoleKey !== "BUSINESS_OWNER") {
      throw new StaffError("Hanya pemilik yang dapat mengatur role Admin.");
    }
  }

  await transaction(async (tx) => {
    await tx.staffProfile.update({
      where: { id: staff.id },
      data: { title: input.title ?? null, bio: input.bio ?? null, color: input.color, branchId: input.branchId ?? null, isActive: input.isActive },
    });
    await tx.staffService.deleteMany({ where: { staffId: staff.id } });
    if (input.serviceIds.length) await tx.staffService.createMany({ data: input.serviceIds.map((serviceId) => ({ staffId: staff.id, serviceId })) });
    if (input.roleKey && membership && membership.role.key !== input.roleKey) {
      const role = await tx.role.findUnique({ where: { key: input.roleKey } });
      if (role) await tx.userBusinessMembership.update({ where: { id: membership.id }, data: { roleId: role.id } });
    }
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "staff.update", entity: "staff", entityId: staff.id });
}

export async function removeStaff(ctx: { businessId: string; actorId: string }, id: string) {
  const staff = await requireStaff(ctx.businessId, id);
  const membership = await db.userBusinessMembership.findUnique({
    where: { userId_businessId: { userId: staff.userId, businessId: ctx.businessId } },
    include: { role: true },
  });
  if (membership?.role.key === "BUSINESS_OWNER") throw new StaffError("Pemilik bisnis tidak dapat dihapus.");
  const upcoming = await db.booking.count({ where: { staffId: id, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] }, startsAt: { gte: new Date() } } });
  if (upcoming > 0) throw new StaffError(`Staf masih memiliki ${upcoming} booking aktif. Pindahkan atau batalkan dulu.`);
  await transaction(async (tx) => {
    await tx.staffProfile.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    await tx.userBusinessMembership.updateMany({ where: { userId: staff.userId, businessId: ctx.businessId }, data: { isActive: false } });
  });
  await audit({ actorId: ctx.actorId, businessId: ctx.businessId, action: "staff.remove", entity: "staff", entityId: id });
}

/** Pemilik/admin yang juga melayani pelanggan dapat membuat profil staf untuk dirinya sendiri. */
export async function ensureOwnStaffProfile(businessId: string, userId: string) {
  await assertWithinLimit(businessId, "staff").catch((e) => {
    // jika profil sudah ada, tidak perlu menghitung ulang
    throw e;
  });
  return db.staffProfile.upsert({
    where: { userId_businessId: { userId, businessId } },
    update: { isActive: true, deletedAt: null },
    create: { userId, businessId, title: "Penyedia layanan" },
  });
}
