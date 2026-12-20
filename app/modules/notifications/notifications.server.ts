import { db } from "~/lib/db.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS, type TemplateKey } from "./templates";

export async function listNotifications(userId: string, page = 1, unreadOnly = false) {
  const { skip, take, pageSize, page: p } = paginate(page, 20);
  const where = { userId, ...(unreadOnly ? { readAt: null } : {}) };
  const [items, total] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    db.notification.count({ where }),
  ]);
  return { items, pagination: pageMeta(p, pageSize, total) };
}

export function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function latestNotifications(userId: string, take = 8) {
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take }),
    unreadCount(userId),
  ]);
  return { items, unread };
}

export function markRead(userId: string, id: string) {
  return db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
}

export function markAllRead(userId: string) {
  return db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}

// ───────── Template per bisnis ─────────

export async function listTemplates(businessId: string) {
  const overrides = await db.notificationTemplate.findMany({ where: { businessId } });
  return TEMPLATE_KEYS.map((key) => {
    const def = DEFAULT_TEMPLATES[key];
    const email = overrides.find((o) => o.key === key && o.channel === "EMAIL");
    return {
      key,
      label: def.label,
      subject: email?.subject ?? def.subject,
      body: email?.body ?? def.body,
      customized: !!email,
    };
  });
}

export async function saveTemplate(businessId: string, key: TemplateKey, subject: string, body: string) {
  for (const channel of ["EMAIL", "IN_APP"] as const) {
    await db.notificationTemplate.upsert({
      where: { businessId_key_channel: { businessId, key, channel } },
      update: { subject, body, isActive: true },
      create: { businessId, key, channel, subject, body },
    });
  }
}

export async function resetTemplate(businessId: string, key: TemplateKey) {
  await db.notificationTemplate.deleteMany({ where: { businessId, key } });
}

export async function listLogs(businessId: string, page = 1) {
  const { skip, take, pageSize, page: p } = paginate(page, 25);
  const where = { businessId };
  const [items, total] = await Promise.all([
    db.notificationLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    db.notificationLog.count({ where }),
  ]);
  return { items, pagination: pageMeta(p, pageSize, total) };
}
