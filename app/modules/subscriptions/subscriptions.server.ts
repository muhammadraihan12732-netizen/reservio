import { DateTime } from "luxon";
import { db, transaction, type Db, Prisma } from "~/lib/db.server";
import { LIMIT_LABEL, FREE_PERIOD_YEARS, PAST_DUE_GRACE_DAYS, RENEWAL_NOTICE_DAYS, type LimitKey, type PlanLimits } from "./plans";
import { notifyBusinessMembers } from "~/services/notification.server";
import { audit } from "~/lib/audit.server";
import { formatShortDate } from "~/lib/utils/format";

export class PlanLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanLimitError";
  }
}

export function parseLimits(json: Prisma.JsonValue): PlanLimits {
  const o = (json ?? {}) as Record<string, number>;
  return {
    branches: o.branches ?? 1,
    staff: o.staff ?? 2,
    services: o.services ?? 5,
    resources: o.resources ?? 3,
    bookingsPerMonth: o.bookingsPerMonth ?? 50,
  };
}

export async function getFreePlan(client: Db = db) {
  const plan = await client.subscriptionPlan.findUnique({ where: { key: "FREE" } });
  if (!plan) throw new Error("Paket FREE belum ada. Jalankan `npm run db:bootstrap`.");
  return plan;
}

/** Langganan aktif bisnis (atau null). */
export async function getSubscription(businessId: string, client: Db = db) {
  return client.subscription.findFirst({
    where: { businessId },
    orderBy: { createdAt: "desc" },
    include: { plan: true, pending: true },
  });
}

/** Paket yang berlaku saat ini; jika langganan berakhir → FREE. */
export async function getEffectivePlan(businessId: string, client: Db = db) {
  const sub = await getSubscription(businessId, client);
  const now = Date.now();
  if (sub) {
    const graceEnd = sub.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * 86_400_000;
    const live =
      (sub.status === "TRIALING" || sub.status === "ACTIVE") ? sub.currentPeriodEnd.getTime() > now
      : sub.status === "PAST_DUE" ? graceEnd > now
      : false;
    if (live) return { plan: sub.plan, subscription: sub, limits: parseLimits(sub.plan.limits) };
  }
  const free = await getFreePlan(client);
  return { plan: free, subscription: sub, limits: parseLimits(free.limits) };
}

export async function getUsage(businessId: string, timezone = "Asia/Jakarta", client: Db = db): Promise<Record<LimitKey, number>> {
  const monthStart = DateTime.now().setZone(timezone).startOf("month").toJSDate();
  const [branches, staff, pendingInvites, services, resources, bookingsPerMonth] = await Promise.all([
    client.businessBranch.count({ where: { businessId, deletedAt: null } }),
    client.staffProfile.count({ where: { businessId, deletedAt: null } }),
    client.staffInvitation.count({ where: { businessId, acceptedAt: null, expiresAt: { gt: new Date() } } }),
    client.service.count({ where: { businessId, deletedAt: null } }),
    client.resource.count({ where: { businessId, deletedAt: null } }),
    client.booking.count({ where: { businessId, createdAt: { gte: monthStart }, status: { notIn: ["CANCELLED", "EXPIRED"] } } }),
  ]);
  return { branches, staff: staff + pendingInvites, services, resources, bookingsPerMonth };
}

/** Lempar PlanLimitError bila menambah `adding` item akan melewati batas paket. */
export async function assertWithinLimit(businessId: string, key: LimitKey, adding = 1, client: Db = db) {
  const { plan, limits } = await getEffectivePlan(businessId, client);
  const limit = limits[key];
  if (limit < 0) return;
  const biz = await client.business.findUnique({ where: { id: businessId }, select: { timezone: true } });
  const usage = await getUsage(businessId, biz?.timezone, client);
  if (usage[key] + adding > limit) {
    throw new PlanLimitError(
      `Batas paket ${plan.name} tercapai (${limit} ${LIMIT_LABEL[key]}). Upgrade paket untuk menambah lebih banyak.`,
    );
  }
}

export async function startTrial(tx: Db, businessId: string) {
  const pro = await tx.subscriptionPlan.findUnique({ where: { key: "PRO" } });
  const free = await getFreePlan(tx);
  const plan = pro && pro.trialDays > 0 ? pro : free;
  const now = new Date();
  if (plan.key === "FREE") {
    return tx.subscription.create({
      data: { businessId, planId: plan.id, status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: DateTime.now().plus({ years: FREE_PERIOD_YEARS }).toJSDate() },
    });
  }
  const end = DateTime.now().plus({ days: plan.trialDays }).toJSDate();
  return tx.subscription.create({
    data: { businessId, planId: plan.id, status: "TRIALING", trialEndsAt: end, currentPeriodStart: now, currentPeriodEnd: end },
  });
}

// ───────────────────────── Perubahan paket ─────────────────────────

export function planPrice(plan: { priceMonthly: number; priceYearly: number }, cycle: "MONTHLY" | "YEARLY") {
  return cycle === "YEARLY" ? plan.priceYearly : plan.priceMonthly;
}

/**
 * Downgrade: berlaku di akhir periode. Ditolak jika penggunaan saat ini melebihi batas paket tujuan.
 * Upgrade/perpanjangan dilakukan lewat pembayaran (lihat payments.service → startSubscriptionCheckout).
 */
export async function scheduleDowngrade(businessId: string, targetKey: string, actorId: string) {
  const [target, current, biz] = await Promise.all([
    db.subscriptionPlan.findUnique({ where: { key: targetKey } }),
    getEffectivePlan(businessId),
    db.business.findUnique({ where: { id: businessId }, select: { timezone: true } }),
  ]);
  if (!target || !target.isActive) throw new PlanLimitError("Paket tidak ditemukan.");
  if (!current.subscription) throw new PlanLimitError("Langganan tidak ditemukan.");
  if (target.sortOrder >= current.plan.sortOrder) throw new PlanLimitError("Paket tujuan bukan downgrade.");

  const limits = parseLimits(target.limits);
  const usage = await getUsage(businessId, biz?.timezone);
  const over = (Object.keys(limits) as LimitKey[]).filter((k) => limits[k] >= 0 && usage[k] > limits[k]);
  if (over.length) {
    throw new PlanLimitError(
      `Tidak bisa downgrade ke ${target.name}. Kurangi dulu: ${over.map((k) => `${LIMIT_LABEL[k]} (${usage[k]}/${limits[k]})`).join(", ")}.`,
    );
  }
  await db.subscription.update({ where: { id: current.subscription.id }, data: { pendingPlanId: target.id } });
  await audit({ actorId, businessId, action: "subscription.downgrade_scheduled", entity: "subscription", entityId: current.subscription.id, metadata: { target: targetKey } });
}

export async function cancelScheduledChange(businessId: string) {
  const sub = await getSubscription(businessId);
  if (sub) await db.subscription.update({ where: { id: sub.id }, data: { pendingPlanId: null, cancelAtPeriodEnd: false } });
}

export async function setCancelAtPeriodEnd(businessId: string, cancel: boolean) {
  const sub = await getSubscription(businessId);
  if (!sub) throw new PlanLimitError("Langganan tidak ditemukan.");
  await db.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: cancel } });
}

/** Dipanggil dari pemrosesan pembayaran yang sukses (di dalam transaksi webhook). */
export async function activateFromPayment(
  tx: Prisma.TransactionClient,
  payment: { id: string; businessId: string; subscriptionId: string | null; planKey: string | null; billingCycle: "MONTHLY" | "YEARLY" | null },
) {
  if (!payment.subscriptionId || !payment.planKey) return null;
  const plan = await tx.subscriptionPlan.findUnique({ where: { key: payment.planKey } });
  const sub = await tx.subscription.findUnique({ where: { id: payment.subscriptionId } });
  if (!plan || !sub) return null;

  const cycle = payment.billingCycle ?? "MONTHLY";
  const now = DateTime.now();
  const stillRunning = sub.planId === plan.id && sub.status === "ACTIVE" && sub.currentPeriodEnd.getTime() > now.toMillis();
  const periodStart = stillRunning ? DateTime.fromJSDate(sub.currentPeriodEnd) : now;
  const periodEnd = periodStart.plus(cycle === "YEARLY" ? { years: 1 } : { months: 1 });

  const updated = await tx.subscription.update({
    where: { id: sub.id },
    data: {
      planId: plan.id,
      status: "ACTIVE",
      billingCycle: cycle,
      currentPeriodStart: stillRunning ? sub.currentPeriodStart : periodStart.toJSDate(),
      currentPeriodEnd: periodEnd.toJSDate(),
      trialEndsAt: null,
      pendingPlanId: null,
      cancelAtPeriodEnd: false,
      renewalNoticeSentAt: null,
    },
  });
  await tx.invoice.updateMany({ where: { paymentId: payment.id }, data: { status: "PAID", paidAt: new Date() } });
  return { subscription: updated, plan };
}

// ───────────────────────── Job: kedaluwarsa & pengingat ─────────────────────────

export async function processSubscriptionLifecycle(): Promise<{ downgraded: number; pastDue: number; notices: number }> {
  const now = new Date();
  const free = await getFreePlan();
  let downgraded = 0;
  let pastDue = 0;
  let notices = 0;

  const ended = await db.subscription.findMany({
    where: { status: { in: ["TRIALING", "ACTIVE", "PAST_DUE"] }, currentPeriodEnd: { lt: now }, plan: { key: { not: "FREE" } } },
    include: { plan: true, business: { select: { name: true, timezone: true } } },
  });

  for (const sub of ended) {
    const graceEnd = sub.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * 86_400_000;
    const toFree = () =>
      db.subscription.update({
        where: { id: sub.id },
        data: {
          planId: free.id,
          status: "ACTIVE",
          trialEndsAt: null,
          pendingPlanId: null,
          cancelAtPeriodEnd: false,
          currentPeriodStart: now,
          currentPeriodEnd: DateTime.now().plus({ years: FREE_PERIOD_YEARS }).toJSDate(),
        },
      });

    if (sub.status === "TRIALING" || sub.cancelAtPeriodEnd) {
      await toFree();
      downgraded++;
    } else if (sub.pendingPlanId && sub.status === "ACTIVE") {
      // Downgrade terjadwal ke paket berbayar lebih rendah → perlu bayar periode berikutnya.
      const pending = await db.subscriptionPlan.findUnique({ where: { id: sub.pendingPlanId } });
      if (pending?.key === "FREE" || !pending) await toFree();
      else await db.subscription.update({ where: { id: sub.id }, data: { planId: pending.id, pendingPlanId: null, status: "PAST_DUE" } });
      downgraded++;
    } else if (sub.status === "ACTIVE") {
      await db.subscription.update({ where: { id: sub.id }, data: { status: "PAST_DUE" } });
      pastDue++;
    } else if (sub.status === "PAST_DUE" && graceEnd < now.getTime()) {
      await toFree();
      downgraded++;
    }
    await audit({ businessId: sub.businessId, action: "subscription.lifecycle", entity: "subscription", entityId: sub.id, metadata: { from: sub.status } });
  }

  // Pengingat perpanjangan
  const soon = await db.subscription.findMany({
    where: {
      status: { in: ["ACTIVE", "TRIALING"] },
      plan: { key: { not: "FREE" } },
      renewalNoticeSentAt: null,
      currentPeriodEnd: { gt: now, lt: new Date(now.getTime() + RENEWAL_NOTICE_DAYS * 86_400_000) },
    },
    include: { plan: true, business: { select: { name: true, timezone: true } } },
  });
  for (const sub of soon) {
    await notifyBusinessMembers(sub.businessId, "subscription:manage", {
      templateKey: "subscription_renewal",
      channels: ["IN_APP", "EMAIL"],
      link: "/business/subscription",
      vars: { plan: sub.plan.name, business: sub.business.name, date: formatShortDate(sub.currentPeriodEnd, sub.business.timezone) },
    });
    await db.subscription.update({ where: { id: sub.id }, data: { renewalNoticeSentAt: now } });
    notices++;
  }
  return { downgraded, pastDue, notices };
}

export async function listPlans() {
  return db.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
}

export { transaction };
