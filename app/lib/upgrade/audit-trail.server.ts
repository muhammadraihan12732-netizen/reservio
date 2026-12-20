/**
 * [FILE BARU] Audit trail helper: mencatat aktivitas user ke AuditLog dengan
 * konteks request (IP, user-agent, endpoint) tanpa mengubah audit.server.ts lama.
 */
import { db } from "~/lib/db.server";
import { clientIp } from "~/lib/rate-limit.server";
import { logStructured } from "~/lib/upgrade/logger.server";

export type AuditAction =
  | "login" | "logout" | "register"
  | "booking.create" | "booking.cancel" | "booking.reschedule" | "booking.checkin" | "booking.complete"
  | "payment.created" | "payment.confirmed" | "payment.refund"
  | "staff.invite" | "staff.remove"
  | "service.create" | "service.update" | "service.delete"
  | "settings.update"
  | "review.report" | "review.hide"
  | "coupon.create" | "coupon.delete"
  | "export.triggered"
  | "admin.business.suspend" | "admin.business.activate"
  | "admin.user.suspend"
  | (string & Record<never, never>); // allows arbitrary string but keeps autocomplete

export type TrailContext = {
  request: Request;
  userId: string;
  businessId?: string | null;
};

/**
 * Catat aktivitas ke AuditLog + structured log.
 * Tidak melempar — kegagalan logging tidak boleh menggagalkan aksi bisnis.
 */
export async function trail(
  ctx: TrailContext,
  action: AuditAction,
  meta: Record<string, unknown> = {},
): Promise<void> {
  const ip = clientIp(ctx.request);
  const ua = ctx.request.headers.get("user-agent")?.slice(0, 200) ?? null;
  const endpoint = new URL(ctx.request.url).pathname.slice(0, 160);

  try {
    await db.auditLog.create({
      data: {
        userId: ctx.userId,
        businessId: ctx.businessId ?? null,
        action,
        targetType: (meta.targetType as string | null) ?? null,
        targetId: (meta.targetId as string | null) ?? null,
        metadata: { ip, ua, endpoint, ...meta } as Record<string, unknown>,
      },
    });
  } catch (err) {
    // Jangan lempar — cukup log
    logStructured("warn", "audit.trail.write_failed", {
      meta: {
        action,
        userId: ctx.userId,
        err: err instanceof Error ? err.message.slice(0, 120) : String(err).slice(0, 120),
      },
    });
  }

  logStructured("info", `audit.${action}`, {
    endpoint,
    meta: {
      userId: ctx.userId,
      businessId: ctx.businessId ?? null,
      ip: ip.slice(0, 45),
    },
  });
}

/**
 * Versi non-async: antre ke microtask queue, tidak di-await.
 * Pakai bila tidak ingin menahan response.
 */
export function trailAsync(
  ctx: TrailContext,
  action: AuditAction,
  meta: Record<string, unknown> = {},
): void {
  void trail(ctx, action, meta).catch(() => undefined);
}
