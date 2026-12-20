/**
 * Business logic autentikasi. Route hanya memanggil fungsi di sini.
 * Pesan error untuk login sengaja generik agar tidak membocorkan keberadaan akun.
 */
import { db, isUniqueViolation, transaction } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { hashPassword, verifyPassword, dummyVerify, randomToken, sha256, generateTotpSecret, verifyTotp } from "~/lib/utils/crypto.server";
import { rateLimit } from "~/lib/rate-limit.server";
import { audit } from "~/lib/audit.server";
import { notify } from "~/services/notification.server";

export class AuthError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
    this.name = "AuthError";
  }
}

const HOUR = 3_600_000;

// ───────────────────────── Registrasi ─────────────────────────

export async function registerUser(input: { email: string; password: string; fullName: string; phone?: string }, ip: string) {
  const rl = rateLimit(`register:${ip}`, { limit: 10, windowMs: HOUR });
  if (!rl.ok) throw new AuthError("Terlalu banyak percobaan pendaftaran. Coba lagi nanti.");

  const setting = await db.platformSetting.findUnique({ where: { key: "allowCustomerRegistration" } });
  if (setting && setting.value === false) throw new AuthError("Pendaftaran sedang ditutup.");

  const role = await db.role.findUnique({ where: { key: "CUSTOMER" } });
  if (!role) throw new Error("Role CUSTOMER belum ada. Jalankan `npm run db:bootstrap`.");

  const passwordHash = await hashPassword(input.password);
  try {
    const user = await db.user.create({
      data: {
        email: input.email,
        passwordHash,
        globalRoleId: role.id,
        profile: { create: { fullName: input.fullName, phone: input.phone } },
      },
    });
    await sendVerificationEmail(user.id);
    await audit({ actorId: user.id, action: "auth.register", entity: "user", entityId: user.id });
    return user;
  } catch (e) {
    if (isUniqueViolation(e, "email")) throw new AuthError("Email sudah terdaftar.", "email");
    throw e;
  }
}

export async function sendVerificationEmail(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, include: { profile: true } });
  if (!user || user.emailVerifiedAt) return;
  await db.verificationToken.updateMany({ where: { userId, type: "EMAIL_VERIFICATION", usedAt: null }, data: { usedAt: new Date() } });
  const token = randomToken(32);
  await db.verificationToken.create({
    data: { userId, type: "EMAIL_VERIFICATION", tokenHash: sha256(token), expiresAt: new Date(Date.now() + 24 * HOUR) },
  });
  const url = `${env.APP_URL}/verify-email?token=${token}`;
  await notify({
    templateKey: "email_verification",
    userId,
    channels: ["EMAIL"],
    vars: { name: user.profile?.fullName ?? "" },
    ctaLabel: "Verifikasi Email",
    ctaUrl: url,
  });
  if (env.isDev) console.info(`[dev] tautan verifikasi email: ${url}`);
}

export async function verifyEmail(token: string) {
  const row = await db.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.type !== "EMAIL_VERIFICATION" || row.usedAt || row.expiresAt < new Date()) {
    throw new AuthError("Tautan verifikasi tidak valid atau sudah kedaluwarsa.");
  }
  await transaction(async (tx) => {
    await tx.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
  });
  return row.userId;
}

// ───────────────────────── Login ─────────────────────────

export type LoginResult = { userId: string } | { needsTotp: true };

export async function authenticate(input: { email: string; password: string; totp?: string }, ip: string): Promise<LoginResult> {
  const ipLimit = rateLimit(`login-ip:${ip}`, { limit: 30, windowMs: 15 * 60_000 });
  const accLimit = rateLimit(`login-acc:${input.email}`, { limit: 8, windowMs: 15 * 60_000 });
  if (!ipLimit.ok || !accLimit.ok) {
    throw new AuthError(`Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.max(ipLimit.retryAfterSec, accLimit.retryAfterSec)} detik.`);
  }

  const user = await db.user.findFirst({ where: { email: input.email, deletedAt: null } });
  if (!user) {
    await dummyVerify(input.password); // samakan waktu respons
    throw new AuthError("Email atau kata sandi salah.");
  }
  const ok = await verifyPassword(input.password, user.passwordHash);
  if (!ok) {
    await audit({ actorId: user.id, action: "auth.login_failed", entity: "user", entityId: user.id, metadata: { ip } });
    throw new AuthError("Email atau kata sandi salah.");
  }
  if (user.status !== "ACTIVE") throw new AuthError("Akun Anda dinonaktifkan. Hubungi dukungan.");

  if (user.totpEnabledAt && user.totpSecret) {
    if (!input.totp) return { needsTotp: true };
    if (!verifyTotp(user.totpSecret, input.totp)) throw new AuthError("Kode 2FA salah.", "totp");
  }
  await audit({ actorId: user.id, action: "auth.login", entity: "user", entityId: user.id });
  return { userId: user.id };
}

// ───────────────────────── Reset & ubah kata sandi ─────────────────────────

export async function requestPasswordReset(email: string, ip: string) {
  const rl = rateLimit(`forgot:${ip}`, { limit: 5, windowMs: HOUR });
  if (!rl.ok) throw new AuthError("Terlalu banyak permintaan. Coba lagi nanti.");
  const user = await db.user.findFirst({ where: { email, deletedAt: null, status: "ACTIVE" }, include: { profile: true } });
  if (!user) return; // respons selalu sama
  await db.verificationToken.updateMany({ where: { userId: user.id, type: "PASSWORD_RESET", usedAt: null }, data: { usedAt: new Date() } });
  const token = randomToken(32);
  await db.verificationToken.create({
    data: { userId: user.id, type: "PASSWORD_RESET", tokenHash: sha256(token), expiresAt: new Date(Date.now() + HOUR) },
  });
  const url = `${env.APP_URL}/reset-password?token=${token}`;
  await notify({ templateKey: "password_reset", userId: user.id, channels: ["EMAIL"], vars: { name: user.profile?.fullName ?? "" }, ctaLabel: "Atur Ulang Kata Sandi", ctaUrl: url });
  if (env.isDev) console.info(`[dev] tautan reset kata sandi: ${url}`);
}

export async function validateResetToken(token: string) {
  const row = await db.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  return !!row && row.type === "PASSWORD_RESET" && !row.usedAt && row.expiresAt > new Date();
}

export async function resetPassword(token: string, password: string) {
  const row = await db.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.type !== "PASSWORD_RESET" || row.usedAt || row.expiresAt < new Date()) {
    throw new AuthError("Tautan tidak valid atau sudah kedaluwarsa.");
  }
  const passwordHash = await hashPassword(password);
  await transaction(async (tx) => {
    await tx.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: row.userId } }); // paksa login ulang di semua perangkat
  });
  await audit({ actorId: row.userId, action: "auth.password_reset", entity: "user", entityId: row.userId });
}

export async function changePassword(userId: string, currentSessionId: string, current: string, next: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifyPassword(current, user.passwordHash))) throw new AuthError("Kata sandi saat ini salah.", "currentPassword");
  const passwordHash = await hashPassword(next);
  await transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId, id: { not: currentSessionId } } });
  });
  await audit({ actorId: userId, action: "auth.password_change", entity: "user", entityId: userId });
}

// ───────────────────────── Sesi ─────────────────────────

export function listSessions(userId: string) {
  return db.session.findMany({ where: { userId, expiresAt: { gt: new Date() } }, orderBy: { lastUsedAt: "desc" } });
}

export function revokeSession(userId: string, sessionId: string) {
  return db.session.deleteMany({ where: { id: sessionId, userId } });
}

export function revokeOtherSessions(userId: string, keepId: string) {
  return db.session.deleteMany({ where: { userId, id: { not: keepId } } });
}

// ───────────────────────── 2FA (TOTP, opsional) ─────────────────────────

export async function beginTotpSetup(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AuthError("Pengguna tidak ditemukan.");
  if (user.totpEnabledAt) throw new AuthError("2FA sudah aktif.");
  const secret = generateTotpSecret();
  await db.user.update({ where: { id: userId }, data: { totpSecret: secret } });
  const uri = `otpauth://totp/Reservio:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Reservio&digits=6&period=30`;
  return { secret, uri };
}

export async function enableTotp(userId: string, code: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.totpSecret || !verifyTotp(user.totpSecret, code)) throw new AuthError("Kode tidak valid.", "code");
  await db.user.update({ where: { id: userId }, data: { totpEnabledAt: new Date() } });
  await audit({ actorId: userId, action: "auth.2fa_enable", entity: "user", entityId: userId });
}

export async function disableTotp(userId: string, password: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw new AuthError("Kata sandi salah.", "password");
  await db.user.update({ where: { id: userId }, data: { totpSecret: null, totpEnabledAt: null } });
  await audit({ actorId: userId, action: "auth.2fa_disable", entity: "user", entityId: userId });
}

// ───────────────────────── Undangan staf ─────────────────────────

export async function getInvitation(token: string) {
  const inv = await db.staffInvitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: { business: { select: { id: true, name: true } }, role: true },
  });
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) return null;
  const existing = await db.user.findFirst({ where: { email: inv.email, deletedAt: null }, select: { id: true } });
  return { ...inv, hasAccount: !!existing };
}

/** Menerima undangan. Pengguna lama harus login dengan email yang sama; pengguna baru membuat akun. */
export async function acceptInvitation(
  token: string,
  opts: { loggedInUserId?: string; fullName?: string; password?: string },
) {
  const inv = await getInvitation(token);
  if (!inv) throw new AuthError("Undangan tidak valid atau sudah kedaluwarsa.");

  let userId = opts.loggedInUserId;
  if (userId) {
    const u = await db.user.findUnique({ where: { id: userId } });
    if (!u || u.email !== inv.email) throw new AuthError("Undangan ini ditujukan untuk email lain. Masuk dengan email yang diundang.");
  } else if (inv.hasAccount) {
    throw new AuthError("Akun dengan email ini sudah ada. Silakan masuk terlebih dahulu.");
  } else {
    if (!opts.fullName || !opts.password) throw new AuthError("Nama lengkap dan kata sandi wajib diisi.");
    const customerRole = await db.role.findUnique({ where: { key: "CUSTOMER" } });
    const created = await db.user.create({
      data: {
        email: inv.email,
        passwordHash: await hashPassword(opts.password),
        emailVerifiedAt: new Date(), // email terbukti lewat tautan undangan
        globalRoleId: customerRole!.id,
        profile: { create: { fullName: opts.fullName } },
      },
    });
    userId = created.id;
  }

  const uid = userId!;
  await transaction(async (tx) => {
    await tx.userBusinessMembership.upsert({
      where: { userId_businessId: { userId: uid, businessId: inv.businessId } },
      update: { roleId: inv.roleId, isActive: true },
      create: { userId: uid, businessId: inv.businessId, roleId: inv.roleId },
    });
    await tx.staffProfile.upsert({
      where: { userId_businessId: { userId: uid, businessId: inv.businessId } },
      update: { isActive: true, deletedAt: null, title: inv.title ?? undefined, branchId: inv.branchId ?? undefined },
      create: { userId: uid, businessId: inv.businessId, title: inv.title, branchId: inv.branchId },
    });
    await tx.staffInvitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
  });
  await audit({ actorId: uid, businessId: inv.businessId, action: "staff.invite_accept", entity: "staff_invitation", entityId: inv.id });
  return { userId: uid, businessId: inv.businessId };
}
