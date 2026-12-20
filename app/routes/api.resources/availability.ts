import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { z } from "zod";
import { clientIp, rateLimit } from "~/lib/rate-limit.server";
import { emptyToUndefined, zDate, zId } from "~/lib/validation/common";
import { computeAvailability, toSlotDTO } from "~/modules/availability/availability.server";
import { db } from "~/lib/db.server";

const query = z.object({
  businessId: zId,
  branchId: zId,
  serviceId: zId,
  date: zDate,
  staffId: z.preprocess(emptyToUndefined, zId.optional()),
  partySize: z.coerce.number().int().min(1).max(100).default(1),
});

/** Slot tersedia — dihitung server, publik, dengan rate limit. Hanya tampilan; validasi akhir terjadi saat membuat booking. */
export async function loader({ request }: LoaderFunctionArgs) {
  const rl = rateLimit(`avail:${clientIp(request)}`, { limit: 90, windowMs: 60_000 });
  if (!rl.ok) return json({ error: "Terlalu banyak permintaan" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });

  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return json({ error: "Parameter tidak valid" }, { status: 400 });
  const q = parsed.data;

  const res = await computeAvailability(db, { ...q, staffId: q.staffId ?? null });
  return json(
    { slots: res.slots.map((s) => toSlotDTO(s, !q.staffId)), reason: res.reason ?? null, timezone: res.timezone, service: res.service ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
