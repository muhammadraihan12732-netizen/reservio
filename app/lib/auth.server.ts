import { createCookie, redirect } from "@remix-run/node";
import { db } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { randomToken, sha256 } from "~/lib/utils/crypto.server";
import { clientIp } from "~/lib/rate-limit.server";
import type { Permission } from "~/lib/constants/permissions";

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

const sessionCookie = createCookie("__rsv_sid", {
  httpOnly: true,
  secure: env.isProd,
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_TTL_MS / 1000,
  secrets: [env.SESSION_SECRET],
});

const businessCookie = createCookie("__rsv_biz", {
  httpOnly: true,
  secure: env.isProd,
  sameSite: "lax",
  path: "/",
  maxAge: 365 * 24 * 3600,
  secrets: [env.SESSION_SECRET],
});

export type Membership = {
  businessId: string;
  businessName: string;
  businessSlug: string;
  businessStatus: string;
  businessTimezone: string;
  roleKey: string;
  permissions: string[];
};

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  timezone: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  sessionId: string;
  globalRole: string;
  globalPermissions: string[];
  memberships: Membership[];
};

// ───────────────────────── Sesi ─────────────────────────

export async function createUserSession(request: Request, userId: string, redirectTo = "/account", extraHeaders?: Headers) {
  const token = randomToken(32);
  await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: request.headers.get("user-agent")?.slice(0, 255) ?? null,
      ipAddress: clientIp(request),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  const headers = new Headers(extraHeaders);
  headers.append("Set-Cookie", await sessionCookie.serialize(token));
  return redirect(safeRedirect(redirectTo), { headers });
}

export async function destroySession(request: Request, redirectTo = "/login") {
  const token = await sessionCookie.parse(request.headers.get("Cookie"));
  if (typeof token === "string") {
    await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }
  const headers = new Headers();
  headers.append("Set-Cookie", await sessionCookie.serialize("", { maxAge: 0 }));
  headers.append("Set-Cookie", await businessCookie.serialize("", { maxAge: 0 }));
  return redirect(redirectTo, { headers });
}

/** Hanya izinkan redirect internal (cegah open redirect). */
export function safeRedirect(to: string | null | undefined, fallback = "/account") {
  if (!to || !to.startsWith("/") || to.startsWith("//") || to.includes("\\")) return fallback;
  return to;
}

// ───────────────────────── Memuat pengguna ─────────────────────────

const cache = new WeakMap<Request, Promise<AuthUser | null>>();

export function getUser(request: Request): Promise<AuthUser | null> {
  let p = cache.get(request);
  if (!p) {
    p = loadUser(request);
    cache.set(request, p);
  }
  return p;
}

async function loadUser(request: Request): Promise<AuthUser | null> {
  const token = await sessionCookie.parse(request.headers.get("Cookie"));
  if (typeof token !== "string" || token.length < 20) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        include: {
          profile: true,
          globalRole: { include: { permissions: { include: { permission: true } } } },
          memberships: {
            where: { isActive: true, business: { deletedAt: null } },
            include: {
              business: { select: { id: true, name: true, slug: true, status: true, timezone: true } },
              role: { include: { permissions: { include: { permission: true } } } },
            },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  const u = session.user;
  if (u.status !== "ACTIVE" || u.deletedAt) return null;

  if (Date.now() - session.lastUsedAt.getTime() > 3_600_000) {
    db.session
      .update({ where: { id: session.id }, data: { lastUsedAt: new Date(), expiresAt: new Date(Date.now() + SESSION_TTL_MS) } })
      .catch(() => undefined);
  }

  return {
    id: u.id,
    email: u.email,
    fullName: u.profile?.fullName ?? u.email,
    phone: u.profile?.phone ?? null,
    avatarUrl: u.profile?.avatarUrl ?? null,
    timezone: u.profile?.timezone ?? "Asia/Jakarta",
    emailVerified: !!u.emailVerifiedAt,
    twoFactorEnabled: !!u.totpEnabledAt,
    sessionId: session.id,
    globalRole: u.globalRole.key,
    globalPermissions: u.globalRole.permissions.map((rp) => rp.permission.key),
    memberships: u.memberships.map((m) => ({
      businessId: m.businessId,
      businessName: m.business.name,
      businessSlug: m.business.slug,
      businessStatus: m.business.status,
      businessTimezone: m.business.timezone,
      roleKey: m.role.key,
      permissions: m.role.permissions.map((rp) => rp.permission.key),
    })),
  };
}

// ───────────────────────── Guard ─────────────────────────

export async function requireUser(request: Request): Promise<AuthUser> {
  const user = await getUser(request);
  if (!user) {
    const url = new URL(request.url);
    const redirectTo = encodeURIComponent(url.pathname + url.search);
    throw redirect(`/login?redirectTo=${redirectTo}`);
  }
  return user;
}

export function userCan(user: Pick<AuthUser, "globalPermissions">, permission: Permission): boolean {
  return user.globalPermissions.includes(permission);
}

export async function requireSuperAdmin(request: Request): Promise<AuthUser> {
  const user = await requireUser(request);
  if (!userCan(user, "platform:manage")) throw new Response("Anda tidak memiliki akses ke area ini.", { status: 403 });
  return user;
}

export async function requireCustomer(request: Request): Promise<AuthUser> {
  const user = await requireUser(request);
  if (!userCan(user, "customer:booking") && !userCan(user, "platform:manage")) {
    throw new Response("Akses ditolak.", { status: 403 });
  }
  return user;
}

export type BusinessContext = {
  user: AuthUser;
  businessId: string;
  businessName: string;
  businessSlug: string;
  timezone: string;
  roleKey: string;
  permissions: ReadonlySet<string>;
  staffProfileId: string | null;
  can: (p: Permission) => boolean;
  /** Daftar bisnis yang bisa dipilih pengguna (untuk switcher). */
  memberships: Membership[];
};

export async function setActiveBusinessHeader(businessId: string) {
  return businessCookie.serialize(businessId);
}

/**
 * Konteks tenant. Seluruh query data bisnis WAJIB memakai `ctx.businessId` sebagai filter.
 * `businessId` tidak pernah diambil dari input pengguna — hanya dari membership yang tervalidasi di DB.
 */
export async function requireBusiness(request: Request, permission?: Permission): Promise<BusinessContext> {
  const user = await requireUser(request);
  if (user.memberships.length === 0) throw redirect("/business/new");

  const preferred = await businessCookie.parse(request.headers.get("Cookie"));
  const membership =
    user.memberships.find((m) => m.businessId === preferred) ?? user.memberships[0]!;

  if (membership.businessStatus === "SUSPENDED") {
    throw new Response("Bisnis ini sedang ditangguhkan. Hubungi dukungan Reservio.", { status: 403 });
  }

  const permissions = new Set(membership.permissions);
  const can = (p: Permission) => permissions.has(p);
  if (permission && !can(permission)) {
    throw new Response("Anda tidak memiliki izin untuk melakukan tindakan ini.", { status: 403 });
  }

  const staff = await db.staffProfile.findFirst({
    where: { userId: user.id, businessId: membership.businessId, deletedAt: null },
    select: { id: true },
  });

  return {
    user,
    businessId: membership.businessId,
    businessName: membership.businessName,
    businessSlug: membership.businessSlug,
    timezone: membership.businessTimezone,
    roleKey: membership.roleKey,
    permissions,
    staffProfileId: staff?.id ?? null,
    can,
    memberships: user.memberships,
  };
}

export function defaultAreaFor(user: AuthUser): string {
  if (userCan(user, "platform:manage")) return "/admin";
  if (user.memberships.length > 0) return "/business";
  return "/account";
}
