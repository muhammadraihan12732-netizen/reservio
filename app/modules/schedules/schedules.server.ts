import { db, transaction, type Db } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { hhmmToMinutes } from "~/lib/utils/time";
import { BOOKING_STATUS } from "~/lib/constants/enums";
import type { CalendarEventDTO } from "~/types";
import { requireStaff } from "~/modules/staff/staff.server";

export class ScheduleError extends Error {}

export function getStaffSchedules(businessId: string, staffId?: string) {
  return db.staffSchedule.findMany({
    where: { staff: { businessId, deletedAt: null, ...(staffId ? { id: staffId } : {}) } },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
  });
}

type Row = { dayOfWeek: number; startTime: string; endTime: string; breakStart?: string; breakEnd?: string };

/** Membaca baris jadwal dari form: start_{d}, end_{d}, bstart_{d}, bend_{d}, off_{d}. */
export function parseScheduleForm(raw: Record<string, unknown>): Row[] {
  const rows: Row[] = [];
  for (let d = 0; d < 7; d++) {
    if (raw[`off_${d}`] === "on") continue;
    const startTime = String(raw[`start_${d}`] ?? "");
    const endTime = String(raw[`end_${d}`] ?? "");
    const bs = String(raw[`bstart_${d}`] ?? "");
    const be = String(raw[`bend_${d}`] ?? "");
    rows.push({ dayOfWeek: d, startTime, endTime, breakStart: bs || undefined, breakEnd: be || undefined });
  }
  return rows;
}

export function validateScheduleRows(rows: Row[]) {
  for (const r of rows) {
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!re.test(r.startTime) || !re.test(r.endTime)) throw new ScheduleError("Format jam tidak valid (HH:mm).");
    if (hhmmToMinutes(r.startTime) >= hhmmToMinutes(r.endTime)) throw new ScheduleError("Jam mulai harus sebelum jam selesai.");
    if (!!r.breakStart !== !!r.breakEnd) throw new ScheduleError("Isi jam mulai dan selesai istirahat sekaligus.");
    if (r.breakStart && r.breakEnd) {
      if (!re.test(r.breakStart) || !re.test(r.breakEnd)) throw new ScheduleError("Format jam istirahat tidak valid.");
      const bs = hhmmToMinutes(r.breakStart);
      const be = hhmmToMinutes(r.breakEnd);
      if (bs >= be || bs < hhmmToMinutes(r.startTime) || be > hhmmToMinutes(r.endTime)) {
        throw new ScheduleError("Istirahat harus berada di dalam jam kerja.");
      }
    }
  }
}

export async function saveStaffSchedule(businessId: string, actorId: string, staffId: string, branchId: string | undefined, rows: Row[]) {
  await requireStaff(businessId, staffId);
  validateScheduleRows(rows);
  if (branchId) {
    const ok = await db.businessBranch.findFirst({ where: { id: branchId, businessId, deletedAt: null }, select: { id: true } });
    if (!ok) throw new ScheduleError("Cabang tidak valid.");
  }
  await transaction(async (tx) => {
    await tx.staffSchedule.deleteMany({ where: { staffId } });
    if (rows.length) {
      await tx.staffSchedule.createMany({
        data: rows.map((r) => ({ staffId, branchId: branchId ?? null, dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, breakStart: r.breakStart ?? null, breakEnd: r.breakEnd ?? null })),
      });
    }
  });
  await audit({ actorId, businessId, action: "staff.schedule_update", entity: "staff", entityId: staffId });
}

// ───────────────────────── Blok waktu / cuti ─────────────────────────

export function listBlocked(businessId: string, from?: Date) {
  return db.blockedSlot.findMany({
    where: { businessId, type: { in: ["BLOCK", "LEAVE"] }, endsAt: { gte: from ?? new Date() } },
    orderBy: { startsAt: "asc" },
    include: {
      staff: { select: { user: { select: { profile: { select: { fullName: true } } } } } },
      branch: { select: { name: true } },
      resource: { select: { name: true } },
    },
  });
}

export async function createBlock(
  businessId: string,
  actorId: string,
  v: { type: "BLOCK" | "LEAVE"; branchId?: string; staffId?: string; resourceId?: string; startsAt: Date; endsAt: Date; reason?: string },
) {
  if (!(v.endsAt > v.startsAt)) throw new ScheduleError("Waktu selesai harus setelah waktu mulai.");
  if (v.type === "LEAVE" && !v.staffId) throw new ScheduleError("Pilih staf untuk cuti.");
  if (v.staffId) await requireStaff(businessId, v.staffId);
  if (v.branchId) {
    const ok = await db.businessBranch.findFirst({ where: { id: v.branchId, businessId, deletedAt: null }, select: { id: true } });
    if (!ok) throw new ScheduleError("Cabang tidak valid.");
  }
  if (v.resourceId) {
    const ok = await db.resource.findFirst({ where: { id: v.resourceId, businessId, deletedAt: null }, select: { id: true } });
    if (!ok) throw new ScheduleError("Resource tidak valid.");
  }
  // Informasikan booking aktif yang bertabrakan (tidak dibatalkan otomatis).
  const conflicts = await db.booking.count({
    where: {
      businessId,
      status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] },
      startsAt: { lt: v.endsAt },
      endsAt: { gt: v.startsAt },
      ...(v.staffId ? { staffId: v.staffId } : {}),
      ...(v.branchId ? { branchId: v.branchId } : {}),
    },
  });
  const slot = await db.blockedSlot.create({
    data: { businessId, branchId: v.branchId ?? null, staffId: v.staffId ?? null, resourceId: v.resourceId ?? null, type: v.type, startsAt: v.startsAt, endsAt: v.endsAt, reason: v.reason, createdBy: actorId },
  });
  await audit({ actorId, businessId, action: "blocked_slot.create", entity: "blocked_slot", entityId: slot.id });
  return { slot, conflicts };
}

// ───────────────────────── Event kalender ─────────────────────────

export async function getCalendarEvents(
  client: Db,
  opts: { businessId: string; from: Date; to: Date; branchId?: string; staffId?: string; includeBlocks?: boolean },
): Promise<CalendarEventDTO[]> {
  const [bookings, blocks] = await Promise.all([
    client.booking.findMany({
      where: {
        businessId: opts.businessId,
        startsAt: { lt: opts.to },
        endsAt: { gt: opts.from },
        status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN", "COMPLETED", "NO_SHOW"] },
        ...(opts.branchId ? { branchId: opts.branchId } : {}),
        ...(opts.staffId ? { staffId: opts.staffId } : {}),
      },
      include: { customer: { select: { name: true } }, items: { select: { name: true } }, staff: { select: { color: true } } },
      take: 1000,
    }),
    opts.includeBlocks === false
      ? Promise.resolve([])
      : client.blockedSlot.findMany({
          where: {
            businessId: opts.businessId,
            startsAt: { lt: opts.to },
            endsAt: { gt: opts.from },
            ...(opts.branchId ? { OR: [{ branchId: opts.branchId }, { branchId: null }] } : {}),
            ...(opts.staffId ? { OR: [{ staffId: opts.staffId }, { staffId: null }] } : {}),
          },
          take: 500,
        }),
  ]);

  const statusColor: Record<string, string> = {
    PENDING: "#f59e0b", CONFIRMED: "#8b5cf6", CHECKED_IN: "#d946ef", COMPLETED: "#22c55e", NO_SHOW: "#ef4444",
  };
  const events: CalendarEventDTO[] = bookings.map((b) => ({
    id: b.id,
    title: `${b.customer.name} · ${b.items.map((i) => i.name).join(", ")}`,
    start: b.startsAt.toISOString(),
    end: b.endsAt.toISOString(),
    color: statusColor[b.status] ?? "#8b5cf6",
    url: `/business/bookings/${b.id}`,
    extendedProps: { kind: "booking", status: BOOKING_STATUS[b.status]?.label ?? b.status, reference: b.reference },
  }));
  for (const bl of blocks) {
    events.push({
      id: `block-${bl.id}`,
      title: bl.reason ? `${bl.type === "HOLIDAY" ? "Libur" : bl.type === "LEAVE" ? "Cuti" : "Blok"}: ${bl.reason}` : bl.type === "HOLIDAY" ? "Libur" : bl.type === "LEAVE" ? "Cuti" : "Blok waktu",
      start: bl.startsAt.toISOString(),
      end: bl.endsAt.toISOString(),
      color: "#64748b",
      extendedProps: { kind: "block" },
    });
  }
  return events;
}
