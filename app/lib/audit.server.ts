import { db, type Db } from "~/lib/db.server";
import { clientIp } from "~/lib/rate-limit.server";
import type { Prisma } from "@prisma/client";

type AuditInput = {
  actorId?: string | null;
  businessId?: string | null;
  action: string; // mis. "booking.cancel"
  entity: string; // mis. "booking"
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  request?: Request;
  client?: Db;
};

/** Mencatat audit log. Kegagalan pencatatan tidak boleh menggagalkan operasi utama. */
export async function audit(input: AuditInput): Promise<void> {
  try {
    await (input.client ?? db).auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        businessId: input.businessId ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
        ipAddress: input.request ? clientIp(input.request) : null,
      },
    });
  } catch (e) {
    console.error("[audit] gagal mencatat audit log", e);
  }
}
