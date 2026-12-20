/**
 * Dispatcher notifikasi multi-channel (in-app, email, WhatsApp).
 * `notify()` TIDAK PERNAH melempar error — kegagalan hanya dicatat di notification_logs.
 */
import { db } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { interpolate } from "~/lib/utils/html";
import { sendEmail, renderEmailLayout } from "~/services/email.server";
import { sendWhatsApp, whatsappAvailable } from "~/services/whatsapp.server";
import { DEFAULT_TEMPLATES, type TemplateKey } from "~/modules/notifications/templates";

type Channel = "IN_APP" | "EMAIL" | "WHATSAPP";

export type NotifyInput = {
  templateKey: TemplateKey;
  vars: Record<string, string | number>;
  userId?: string | null;
  businessId?: string | null;
  link?: string;
  channels?: Channel[];
  /** Untuk penerima tanpa akun (mis. undangan staf). */
  to?: { email?: string; phone?: string };
  ctaLabel?: string;
  ctaUrl?: string;
};

async function resolveTemplate(templateKey: TemplateKey, channel: "IN_APP" | "EMAIL", businessId?: string | null) {
  const base = DEFAULT_TEMPLATES[templateKey];
  const override = await db.notificationTemplate.findFirst({
    where: { key: templateKey, channel, isActive: true, businessId: businessId ?? null },
  });
  const fallbackPlatform =
    !override && businessId
      ? await db.notificationTemplate.findFirst({ where: { key: templateKey, channel, isActive: true, businessId: null } })
      : null;
  const t = override ?? fallbackPlatform;
  return {
    subject: t?.subject ?? base.subject,
    title: base.title,
    body: t?.body ?? base.body,
  };
}

export async function notify(input: NotifyInput): Promise<void> {
  try {
    const channels = input.channels ?? ["IN_APP", "EMAIL"];
    const user = input.userId
      ? await db.user.findUnique({ where: { id: input.userId }, include: { profile: true } })
      : null;
    const email = input.to?.email ?? user?.email;
    const phone = input.to?.phone ?? user?.profile?.phone ?? undefined;
    const vars = { name: user?.profile?.fullName ?? "", ...input.vars };

    if (channels.includes("IN_APP") && user) {
      const t = await resolveTemplate(input.templateKey, "IN_APP", input.businessId);
      const n = await db.notification.create({
        data: {
          userId: user.id,
          businessId: input.businessId ?? null,
          type: input.templateKey,
          title: interpolate(t.title, vars),
          body: interpolate(t.body, vars),
          link: input.link ?? null,
        },
      });
      await db.notificationLog.create({
        data: { notificationId: n.id, userId: user.id, businessId: input.businessId ?? null, channel: "IN_APP", templateKey: input.templateKey, recipient: user.email, status: "SENT" },
      });
    }

    if (channels.includes("EMAIL") && email) {
      const t = await resolveTemplate(input.templateKey, "EMAIL", input.businessId);
      const subject = interpolate(t.subject, vars);
      const body = interpolate(t.body, vars);
      const ctaUrl = input.ctaUrl ?? (input.link ? `${env.APP_URL}${input.link}` : undefined);
      const res = await sendEmail({
        to: email,
        subject,
        html: renderEmailLayout({ title: interpolate(t.title, vars), body, ctaLabel: input.ctaLabel ?? (ctaUrl ? "Buka Reservio" : undefined), ctaUrl }),
        text: `${body}${ctaUrl ? `\n\n${ctaUrl}` : ""}`,
      });
      await db.notificationLog.create({
        data: { userId: user?.id ?? null, businessId: input.businessId ?? null, channel: "EMAIL", templateKey: input.templateKey, recipient: email, status: res.status, error: res.error ?? null, providerId: res.providerId ?? null },
      });
    }

    if (channels.includes("WHATSAPP") && phone && whatsappAvailable()) {
      const settings = input.businessId
        ? await db.businessSetting.findUnique({ where: { businessId: input.businessId }, select: { notifyWhatsapp: true } })
        : null;
      if (!input.businessId || settings?.notifyWhatsapp) {
        const t = await resolveTemplate(input.templateKey, "IN_APP", input.businessId);
        const res = await sendWhatsApp({ to: phone, body: interpolate(t.body, vars) });
        await db.notificationLog.create({
          data: { userId: user?.id ?? null, businessId: input.businessId ?? null, channel: "WHATSAPP", templateKey: input.templateKey, recipient: phone, status: res.status, error: res.error ?? null, providerId: res.providerId ?? null },
        });
      }
    }
  } catch (e) {
    console.error("[notify] gagal", input.templateKey, e);
  }
}

/** Kirim ke semua anggota bisnis yang memiliki permission tertentu (mis. pemilik/admin). */
export async function notifyBusinessMembers(businessId: string, permission: string, input: Omit<NotifyInput, "userId" | "businessId">) {
  const members = await db.userBusinessMembership.findMany({
    where: { businessId, isActive: true, role: { permissions: { some: { permission: { key: permission } } } } },
    select: { userId: true },
  });
  await Promise.all(members.map((m) => notify({ ...input, userId: m.userId, businessId, channels: input.channels ?? ["IN_APP"] })));
}
