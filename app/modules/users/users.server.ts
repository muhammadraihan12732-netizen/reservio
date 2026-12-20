import { db } from "~/lib/db.server";
import type { Prisma } from "@prisma/client";
import { AuthError } from "~/modules/auth/auth.server";
import { audit } from "~/lib/audit.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";
import { isValidTimezone } from "~/lib/utils/time";

export async function updateProfile(userId: string, input: { fullName: string; phone?: string; timezone: string }) {
  if (!isValidTimezone(input.timezone)) throw new AuthError("Zona waktu tidak valid.");
  await db.userProfile.upsert({
    where: { userId },
    update: { fullName: input.fullName, phone: input.phone ?? null, timezone: input.timezone },
    create: { userId, fullName: input.fullName, phone: input.phone, timezone: input.timezone },
  });
  await audit({ actorId: userId, action: "user.profile_update", entity: "user", entityId: userId });
}

export async function setAvatar(userId: string, url: string) {
  await db.userProfile.update({ where: { userId }, data: { avatarUrl: url } });
}

// ───────── Admin ─────────

export async function listUsers(opts: { q?: string; status?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 20);
  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    ...(opts.status === "ACTIVE" || opts.status === "SUSPENDED" ? { status: opts.status } : {}),
    ...(opts.q
      ? { OR: [{ email: { contains: opts.q, mode: "insensitive" as const } }, { profile: { fullName: { contains: opts.q, mode: "insensitive" as const } } }] }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: { profile: true, globalRole: { select: { key: true } }, _count: { select: { memberships: true, bookings: true } } },
    }),
    db.user.count({ where }),
  ]);
  return { items, pagination: pageMeta(page, pageSize, total) };
}

export async function setUserStatus(actorId: string, userId: string, status: "ACTIVE" | "SUSPENDED") {
  if (actorId === userId) throw new AuthError("Anda tidak bisa menonaktifkan akun sendiri.");
  const target = await db.user.findUnique({ where: { id: userId }, include: { globalRole: true } });
  if (!target) throw new AuthError("Pengguna tidak ditemukan.");
  if (target.globalRole.key === "SUPER_ADMIN") throw new AuthError("Super Admin tidak dapat dinonaktifkan dari sini.");
  await db.user.update({ where: { id: userId }, data: { status } });
  if (status === "SUSPENDED") await db.session.deleteMany({ where: { userId } });
  await audit({ actorId, action: `user.${status === "ACTIVE" ? "activate" : "suspend"}`, entity: "user", entityId: userId });
}
