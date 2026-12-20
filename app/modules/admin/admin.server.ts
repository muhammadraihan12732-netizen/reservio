import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { DateTime } from "luxon";
import { db, Prisma } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { audit } from "~/lib/audit.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";
import { getFreePlan, parseLimits } from "~/modules/subscriptions/subscriptions.server";
import { whatsappAvailable } from "~/services/whatsapp.server";
import { DEFAULT_PLATFORM_SETTINGS } from "~/modules/auth/bootstrap.server";

export class AdminError extends Error {}

// ───────── Langganan ─────────

export async function listSubscriptions(opts: { status?: string; plan?: string; q?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 20);
  // satu baris per bisnis: langganan terbaru
  const latest = await db.$queryRaw<{ id: string }[]>`SELECT DISTINCT ON ("businessId") "id" FROM "subscriptions" ORDER BY "businessId", "createdAt" DESC`;
  const where: Prisma.SubscriptionWhereInput = {
    id: { in: latest.map((l) => l.id) },
    ...(opts.status ? { status: opts.status as "ACTIVE" } : {}),
    ...(opts.plan ? { plan: { key: opts.plan } } : {}),
    ...(opts.q ? { business: { name: { contains: opts.q, mode: "insensitive" } } } : {}),
  };
  const [items, total] = await Promise.all([
    db.subscription.findMany({ where, orderBy: { currentPeriodEnd: "asc" }, skip, take, include: { plan: true, business: { select: { id: true, name: true, owner: { select: { email: true } } } } } }),
    db.subscription.count({ where }),
  ]);
  return { items, pagination: pageMeta(page, pageSize, total) };
}

/** Admin mengubah paket secara manual (mis. kompensasi, hadiah, atau akun Enterprise yang ditagih di luar sistem). */
export async function adminSetSubscription(actorId: string, businessId: string, planKey: string, extendDays: number) {
  const plan = await db.subscriptionPlan.findUnique({ where: { key: planKey } });
  if (!plan) throw new AdminError("Paket tidak ditemukan.");
  const sub = await db.subscription.findFirst({ where: { businessId }, orderBy: { createdAt: "desc" } });
  if (!sub) throw new AdminError("Langganan bisnis tidak ditemukan.");
  const end = plan.key === "FREE" ? DateTime.now().plus({ years: 10 }) : DateTime.fromJSDate(sub.currentPeriodEnd > new Date() && sub.planId === plan.id ? sub.currentPeriodEnd : new Date()).plus({ days: Math.max(1, extendDays) });
  await db.subscription.update({
    where: { id: sub.id },
    data: { planId: plan.id, status: "ACTIVE", trialEndsAt: null, pendingPlanId: null, cancelAtPeriodEnd: false, currentPeriodStart: new Date(), currentPeriodEnd: end.toJSDate(), renewalNoticeSentAt: null },
  });
  await audit({ actorId, businessId, action: "subscription.admin_set", entity: "subscription", entityId: sub.id, metadata: { plan: planKey, extendDays } });
}

export async function updatePlan(actorId: string, key: string, v: { priceMonthly: number; priceYearly: number; trialDays: number; limits: Record<string, number>; isActive: boolean }) {
  const free = await getFreePlan();
  if (key === free.key && !v.isActive) throw new AdminError("Paket Free tidak boleh dinonaktifkan.");
  const current = await db.subscriptionPlan.findUnique({ where: { key } });
  if (!current) throw new AdminError("Paket tidak ditemukan.");
  await db.subscriptionPlan.update({
    where: { key },
    data: { priceMonthly: v.priceMonthly, priceYearly: v.priceYearly, trialDays: v.trialDays, limits: { ...parseLimits(current.limits), ...v.limits } as Prisma.InputJsonValue, isActive: v.isActive },
  });
  await audit({ actorId, action: "plan.update", entity: "subscription_plan", entityId: current.id, metadata: { key } });
}

export function listPlansAdmin() {
  return db.subscriptionPlan.findMany({ orderBy: { sortOrder: "asc" } });
}

// ───────── Transaksi global ─────────

export async function listGlobalTransactions(opts: { status?: string; type?: string; q?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 25);
  const where: Prisma.PaymentWhereInput = {
    ...(opts.status ? { status: opts.status as "PAID" } : {}),
    ...(opts.type ? { type: opts.type as "FULL" } : {}),
    ...(opts.q ? { OR: [{ providerOrderId: { contains: opts.q, mode: "insensitive" } }, { business: { name: { contains: opts.q, mode: "insensitive" } } }] } : {}),
  };
  const [items, total, paid] = await Promise.all([
    db.payment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { business: { select: { name: true } }, booking: { select: { reference: true } } } }),
    db.payment.count({ where }),
    db.payment.aggregate({ where: { ...where, status: "PAID" }, _sum: { amount: true } }),
  ]);
  return { items, pagination: pageMeta(page, pageSize, total), paidTotal: paid._sum.amount ?? 0 };
}

// ───────── Audit log ─────────

export async function listAuditLogs(opts: { q?: string; entity?: string; businessId?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 30);
  const where: Prisma.AuditLogWhereInput = {
    ...(opts.entity ? { entity: opts.entity } : {}),
    ...(opts.businessId ? { businessId: opts.businessId } : {}),
    ...(opts.q ? { OR: [{ action: { contains: opts.q, mode: "insensitive" } }, { actor: { email: { contains: opts.q, mode: "insensitive" } } }, { entityId: opts.q }] } : {}),
  };
  const [items, total, entities] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { actor: { select: { email: true } }, business: { select: { name: true } } } }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({ by: ["entity"], _count: true, orderBy: { _count: { entity: "desc" } }, take: 20 }),
  ]);
  return { items, pagination: pageMeta(page, pageSize, total), entities: entities.map((e) => e.entity) };
}

export async function listBusinessAudit(businessId: string, page = 1) {
  return listAuditLogs({ businessId, page });
}

// ───────── Pengaturan platform ─────────

export async function getPlatformSettings(): Promise<Record<string, unknown>> {
  const rows = await db.platformSetting.findMany();
  return { ...DEFAULT_PLATFORM_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

export async function getPublicPlatformSettings() {
  const s = await getPlatformSettings();
  return {
    appName: String(s.appName ?? "Reservio"),
    supportEmail: String(s.supportEmail ?? ""),
    maintenanceMode: s.maintenanceMode === true,
    maintenanceMessage: String(s.maintenanceMessage ?? ""),
    allowBusinessRegistration: s.allowBusinessRegistration !== false,
    allowCustomerRegistration: s.allowCustomerRegistration !== false,
  };
}

export async function savePlatformSettings(actorId: string, v: Record<string, string | boolean>) {
  for (const [key, value] of Object.entries(v)) {
    if (!(key in DEFAULT_PLATFORM_SETTINGS)) continue;
    await db.platformSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
  await audit({ actorId, action: "platform.settings_update", entity: "platform_settings", metadata: { keys: Object.keys(v) } });
}

// ───────── Kesehatan sistem & backup ─────────

export async function getSystemHealth() {
  const started = Date.now();
  let dbOk = false;
  let dbLatency = 0;
  let dbVersion = "";
  try {
    const t = Date.now();
    const r = await db.$queryRaw<{ version: string }[]>`SELECT version() AS version`;
    dbLatency = Date.now() - t;
    dbVersion = r[0]?.version?.split(" ").slice(0, 2).join(" ") ?? "";
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const dayAgo = new Date(Date.now() - 86_400_000);
  const [pendingRefunds, stalePending, failedEmails, failedPayments, webhookEvents, dbSize] = dbOk
    ? await Promise.all([
        db.refund.count({ where: { status: "PENDING" } }),
        db.booking.count({ where: { status: "PENDING", expiresAt: { lt: new Date(Date.now() - 10 * 60_000) } } }),
        db.notificationLog.count({ where: { status: "FAILED", createdAt: { gte: dayAgo } } }),
        db.payment.count({ where: { status: "FAILED", createdAt: { gte: dayAgo } } }),
        db.paymentTransaction.count({ where: { createdAt: { gte: dayAgo } } }),
        db.$queryRaw<{ size: string }[]>`SELECT pg_size_pretty(pg_database_size(current_database())) AS size`,
      ])
    : [0, 0, 0, 0, 0, [{ size: "-" }]];

  const mem = process.memoryUsage();
  return {
    checkedAt: new Date(),
    db: { ok: dbOk, latencyMs: dbLatency, version: dbVersion, size: dbSize[0]?.size ?? "-" },
    app: { uptimeSec: Math.round(process.uptime()), node: process.version, rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), env: env.NODE_ENV },
    integrations: {
      payment: env.PAYMENT_PROVIDER === "midtrans" ? (env.MIDTRANS_SERVER_KEY ? "Midtrans terkonfigurasi" : "Midtrans: server key kosong") : "Mock (hanya development)",
      email: env.RESEND_API_KEY ? "Resend terkonfigurasi" : "Belum dikonfigurasi (email dilewati)",
      whatsapp: whatsappAvailable() ? "Aktif" : "Nonaktif",
      storage: env.STORAGE_DRIVER === "s3" ? (env.S3_BUCKET ? `S3: ${env.S3_BUCKET}` : "S3: bucket kosong") : "Disk lokal",
    },
    queues: { pendingRefunds, stalePending, failedEmails, failedPayments, webhookEvents },
    elapsedMs: Date.now() - started,
  };
}

export async function listBackups() {
  const dir = path.resolve(env.BACKUP_DIR);
  try {
    const out: { name: string; sizeMb: number; modifiedAt: Date }[] = [];
    const walk = async (d: string, depth: number) => {
      for (const e of await readdir(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && depth < 3) await walk(full, depth + 1);
        else if (e.isFile() && /\.(sql|gz|dump)$/i.test(e.name)) {
          const s = await stat(full);
          out.push({ name: path.relative(dir, full), sizeMb: Math.round((s.size / 1048576) * 100) / 100, modifiedAt: s.mtime });
        }
      }
    };
    await walk(dir, 0);
    return { dir, files: out.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime()).slice(0, 15) };
  } catch {
    return { dir, files: [] };
  }
}
