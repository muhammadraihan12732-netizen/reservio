import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { z } from "zod";
import { requireBusiness, requireUser } from "~/lib/auth.server";
import { db } from "~/lib/db.server";
import { emptyToUndefined, zId, zIsoDateTime } from "~/lib/validation/common";
import { getCalendarEvents } from "~/modules/schedules/schedules.server";
import { BOOKING_STATUS } from "~/lib/constants/enums";
import type { CalendarEventDTO } from "~/types";

const query = z.object({
  scope: z.enum(["business", "customer"]),
  from: zIsoDateTime,
  to: zIsoDateTime,
  branchId: z.preprocess(emptyToUndefined, zId.optional()),
  staffId: z.preprocess(emptyToUndefined, zId.optional()),
});

const NO_STAFF = "00000000-0000-0000-0000-000000000000";
const CUSTOMER_COLORS: Record<string, string> = { PENDING: "#f59e0b", CONFIRMED: "#8b5cf6", CHECKED_IN: "#d946ef", COMPLETED: "#22c55e" };

export async function loader({ request }: LoaderFunctionArgs) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return json({ error: "Parameter tidak valid" }, { status: 400 });
  const { scope, branchId, staffId } = parsed.data;
  const from = new Date(parsed.data.from);
  const to = new Date(parsed.data.to);
  if (to <= from || to.getTime() - from.getTime() > 70 * 86_400_000) return json({ error: "Rentang tidak valid" }, { status: 400 });

  if (scope === "customer") {
    const user = await requireUser(request);
    const list = await db.booking.findMany({
      where: { userId: user.id, startsAt: { lt: to }, endsAt: { gt: from }, status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN", "COMPLETED"] } },
      include: { business: { select: { name: true } }, items: { select: { name: true } } },
      take: 500,
    });
    const events: CalendarEventDTO[] = list.map((b) => ({
      id: b.id,
      title: `${b.items.map((i) => i.name).join(", ")} · ${b.business.name}`,
      start: b.startsAt.toISOString(),
      end: b.endsAt.toISOString(),
      color: CUSTOMER_COLORS[b.status],
      url: `/account/bookings/${b.id}`,
      extendedProps: { status: BOOKING_STATUS[b.status]?.label },
    }));
    return json(events, { headers: { "Cache-Control": "private, no-store" } });
  }

  const ctx = await requireBusiness(request, "schedule:read");
  // Staf biasa hanya melihat jadwalnya sendiri; pengelola melihat semua + blok waktu.
  const onlyOwn = !ctx.can("booking:manage");
  const events = await getCalendarEvents(db, {
    businessId: ctx.businessId,
    from,
    to,
    branchId,
    staffId: onlyOwn ? (ctx.staffProfileId ?? NO_STAFF) : staffId,
    includeBlocks: !onlyOwn,
  });
  return json(events, { headers: { "Cache-Control": "private, no-store" } });
}
