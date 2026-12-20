/**
 * Availability engine — SATU-SATUNYA tempat aturan ketersediaan didefinisikan.
 * Dipakai untuk (1) menampilkan slot ke pelanggan dan (2) validasi ulang di dalam transaksi
 * pembuatan/reschedule booking (setelah lock diambil), sehingga keduanya tidak pernah berbeda aturan.
 *
 * Aturan ringkas:
 *  - Slot dibuat per `slotIntervalMin` mulai dari jam buka cabang, di zona waktu cabang.
 *  - Staf harus bekerja (jadwal; bila staf belum punya jadwal sama sekali → mengikuti jam cabang),
 *    di luar istirahat, cuti, blok waktu, dan tidak bentrok dengan booking aktif (+ buffer).
 *  - Resource (bila layanan membutuhkannya) harus bebas. Layanan grup (capacity > 1) memakai hitungan kursi.
 *  - Booking aktif = CONFIRMED, CHECKED_IN, atau PENDING yang belum kedaluwarsa.
 */
import { db, type Db } from "~/lib/db.server";
import { MIN, DAY, dateInZone, localDayBounds, localTimeToMs, hhmmToMinutes } from "~/lib/utils/time";
import { overlaps, mergeIntervals, subtractIntervals, intersectIntervals, type Interval } from "~/lib/utils/intervals";
import type { SlotDTO } from "~/types";

export type AvailabilityQuery = {
  businessId: string;
  branchId: string;
  serviceId: string;
  date: string; // YYYY-MM-DD (zona waktu cabang)
  staffId?: string | null;
  partySize?: number;
  excludeBookingId?: string;
  /** Booking yang dibuat oleh bisnis boleh melewati batas minimal pemberitahuan / maksimal hari ke depan. */
  ignoreLeadTime?: boolean;
  nowMs?: number;
};

export type Slot = {
  startMs: number;
  endMs: number;
  blockEndMs: number;
  staffId: string | null;
  staffName: string | null;
  resourceId: string | null;
  spotsLeft: number;
};

type StaffCand = {
  id: string;
  name: string;
  windows: Interval[]; // jam kerja bersih (setelah dikurangi istirahat & dipotong jam cabang)
  load: number;
};

export type AvailabilityResult = {
  slots: Slot[];
  timezone: string;
  reason?: string;
  service?: { id: string; durationMin: number; bufferMin: number; capacity: number; maxPartySize: number };
};

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "CHECKED_IN"] as const;

export async function computeAvailability(client: Db, q: AvailabilityQuery): Promise<AvailabilityResult> {
  const now = q.nowMs ?? Date.now();
  const partySize = Math.max(1, q.partySize ?? 1);

  const branch = await client.businessBranch.findFirst({
    where: { id: q.branchId, businessId: q.businessId, deletedAt: null, isActive: true, business: { status: "ACTIVE", deletedAt: null } },
    include: { hours: true },
  });
  if (!branch) return { slots: [], timezone: "Asia/Jakarta", reason: "Cabang tidak tersedia." };
  const tz = branch.timezone;

  const service = await client.service.findFirst({
    where: { id: q.serviceId, businessId: q.businessId, isActive: true, deletedAt: null },
    include: { branchLinks: { select: { branchId: true } } },
  });
  if (!service) return { slots: [], timezone: tz, reason: "Layanan tidak tersedia." };
  const svcInfo = { id: service.id, durationMin: service.durationMin, bufferMin: service.bufferMin, capacity: service.capacity, maxPartySize: service.maxPartySize };
  if (service.branchLinks.length > 0 && !service.branchLinks.some((l) => l.branchId === branch.id)) {
    return { slots: [], timezone: tz, reason: "Layanan ini tidak tersedia di cabang yang dipilih.", service: svcInfo };
  }
  if (partySize > service.maxPartySize) {
    return { slots: [], timezone: tz, reason: `Maksimal ${service.maxPartySize} orang per booking.`, service: svcInfo };
  }

  const settings = (await client.businessSetting.findUnique({ where: { businessId: q.businessId } })) ?? {
    slotIntervalMin: 30, minNoticeMin: 60, maxAdvanceDays: 60,
  };

  const day = localDayBounds(q.date, tz);
  const hoursRow = branch.hours.find((h) => h.dayOfWeek === day.dayOfWeek);
  if (!hoursRow || hoursRow.isClosed) return { slots: [], timezone: tz, reason: "Cabang tutup pada hari ini.", service: svcInfo };
  const openMs = localTimeToMs(q.date, hoursRow.openTime, tz);
  const closeMs = localTimeToMs(q.date, hoursRow.closeTime, tz);
  const branchOpen: Interval[] = [{ start: openMs, end: closeMs }];

  // ── Blok waktu ──
  const blocks = await client.blockedSlot.findMany({
    where: {
      businessId: q.businessId,
      startsAt: { lt: new Date(day.end) },
      endsAt: { gt: new Date(day.start) },
      OR: [{ branchId: null }, { branchId: branch.id }],
    },
  });
  const branchBlocks: Interval[] = blocks.filter((b) => !b.staffId && !b.resourceId).map((b) => ({ start: b.startsAt.getTime(), end: b.endsAt.getTime() }));
  if (subtractIntervals(branchOpen, branchBlocks).length === 0) {
    const holiday = blocks.find((b) => b.type === "HOLIDAY" && !b.staffId && !b.resourceId);
    return { slots: [], timezone: tz, reason: holiday ? `Libur${holiday.reason ? `: ${holiday.reason}` : ""}.` : "Tidak tersedia pada tanggal ini.", service: svcInfo };
  }

  const isGroup = service.capacity > 1;

  // ── Kandidat staf ──
  let staffCands: StaffCand[] = [];
  if (service.requiresStaff) {
    const linked = await client.staffService.count({ where: { serviceId: service.id, staff: { businessId: q.businessId, deletedAt: null, isActive: true } } });
    const rows = await client.staffProfile.findMany({
      where: {
        businessId: q.businessId,
        isActive: true,
        deletedAt: null,
        OR: [{ branchId: null }, { branchId: branch.id }],
        ...(linked > 0 ? { services: { some: { serviceId: service.id } } } : {}),
        ...(q.staffId ? { id: q.staffId } : {}),
      },
      include: { user: { select: { profile: { select: { fullName: true } }, email: true } }, schedules: true },
    });
    staffCands = rows.map((s) => {
      const todays = s.schedules.filter((sc) => sc.dayOfWeek === day.dayOfWeek && (sc.branchId === null || sc.branchId === branch.id));
      let windows: Interval[];
      if (s.schedules.length === 0) {
        windows = [...branchOpen];
      } else {
        windows = [];
        for (const sc of todays) {
          let w: Interval[] = [{ start: localTimeToMs(q.date, sc.startTime, tz), end: localTimeToMs(q.date, sc.endTime, tz) }];
          if (sc.breakStart && sc.breakEnd && hhmmToMinutes(sc.breakStart) < hhmmToMinutes(sc.breakEnd)) {
            w = subtractIntervals(w, [{ start: localTimeToMs(q.date, sc.breakStart, tz), end: localTimeToMs(q.date, sc.breakEnd, tz) }]);
          }
          windows.push(...w);
        }
      }
      const staffBlocks: Interval[] = blocks.filter((b) => b.staffId === s.id).map((b) => ({ start: b.startsAt.getTime(), end: b.endsAt.getTime() }));
      windows = subtractIntervals(intersectIntervals(mergeIntervals(windows), branchOpen), [...branchBlocks, ...staffBlocks]);
      return { id: s.id, name: s.user.profile?.fullName ?? s.user.email, windows, load: 0 };
    });
    if (staffCands.length === 0) {
      return {
        slots: [], timezone: tz, service: svcInfo,
        reason: q.staffId ? "Staf yang dipilih tidak melayani layanan ini di cabang tersebut." : "Belum ada staf yang melayani layanan ini.",
      };
    }
  }

  // ── Resource ──
  const needsResource = !!service.resourceType && !isGroup;
  let resources: { id: string; blocks: Interval[] }[] = [];
  if (needsResource) {
    const rs = await client.resource.findMany({
      where: { businessId: q.businessId, branchId: branch.id, type: service.resourceType!, isActive: true, deletedAt: null, capacity: { gte: partySize } },
      orderBy: { name: "asc" },
    });
    resources = rs.map((r) => ({ id: r.id, blocks: blocks.filter((b) => b.resourceId === r.id).map((b) => ({ start: b.startsAt.getTime(), end: b.endsAt.getTime() })) }));
    if (resources.length === 0) return { slots: [], timezone: tz, reason: `Belum ada ${service.resourceType} yang tersedia untuk ${partySize} orang.`, service: svcInfo };
  }

  // ── Booking aktif pada hari tsb ──
  const bookings = await client.booking.findMany({
    where: {
      businessId: q.businessId,
      startsAt: { lt: new Date(day.end) },
      blockEndsAt: { gt: new Date(day.start) },
      ...(q.excludeBookingId ? { id: { not: q.excludeBookingId } } : {}),
      OR: [
        { status: { in: ["CONFIRMED", "CHECKED_IN"] } },
        { status: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date(now) } }] },
      ],
    },
    select: { staffId: true, startsAt: true, blockEndsAt: true, partySize: true, items: { select: { serviceId: true } }, resources: { select: { resourceId: true } } },
    take: 3000,
  });
  const occ = bookings.map((b) => ({
    staffId: b.staffId,
    start: b.startsAt.getTime(),
    end: b.blockEndsAt.getTime(),
    partySize: b.partySize,
    serviceIds: b.items.map((i) => i.serviceId),
    resourceIds: b.resources.map((r) => r.resourceId),
  }));
  for (const s of staffCands) s.load = occ.filter((o) => o.staffId === s.id).length;
  staffCands.sort((a, b) => a.load - b.load || a.name.localeCompare(b.name));

  const step = Math.max(5, settings.slotIntervalMin) * MIN;
  const dur = service.durationMin * MIN;
  const buf = service.bufferMin * MIN;
  const minStart = q.ignoreLeadTime ? now : now + settings.minNoticeMin * MIN;
  const maxStart = q.ignoreLeadTime ? Number.POSITIVE_INFINITY : now + settings.maxAdvanceDays * DAY;

  const slots: Slot[] = [];
  for (let s = openMs; s + dur <= closeMs; s += step) {
    if (s < minStart || s > maxStart) continue;
    const e = s + dur;
    const be = e + buf;
    if (branchBlocks.some((b) => overlaps(s, e, b.start, b.end))) continue;

    // Kursi (layanan grup)
    let spotsLeft = 1;
    if (isGroup) {
      const seatsTaken = occ.filter((o) => o.start === s && o.serviceIds.includes(service.id)).reduce((a, o) => a + o.partySize, 0);
      spotsLeft = service.capacity - seatsTaken;
      if (spotsLeft < partySize) continue;
    }

    // Staf
    let staff: StaffCand | null = null;
    if (service.requiresStaff) {
      staff =
        staffCands.find((c) => {
          if (!c.windows.some((w) => w.start <= s && e <= w.end)) return false;
          return !occ.some((o) => {
            if (o.staffId !== c.id || !overlaps(s, be, o.start, o.end)) return false;
            const sameClass = isGroup && o.start === s && o.serviceIds.includes(service.id);
            return !sameClass;
          });
        }) ?? null;
      if (!staff) continue;
    } else if (!needsResource && !isGroup) {
      // Tanpa staf & tanpa resource: layanan itu sendiri adalah satu unit.
      if (occ.some((o) => o.serviceIds.includes(service.id) && overlaps(s, be, o.start, o.end))) continue;
    }

    // Resource
    let resourceId: string | null = null;
    if (needsResource) {
      const r = resources.find((res) => !res.blocks.some((b) => overlaps(s, e, b.start, b.end)) && !occ.some((o) => o.resourceIds.includes(res.id) && overlaps(s, be, o.start, o.end)));
      if (!r) continue;
      resourceId = r.id;
    }

    slots.push({ startMs: s, endMs: e, blockEndMs: be, staffId: staff?.id ?? null, staffName: staff?.name ?? null, resourceId, spotsLeft });
  }

  return {
    slots,
    timezone: tz,
    service: svcInfo,
    reason: slots.length === 0 ? "Tidak ada slot tersedia pada tanggal ini. Coba tanggal lain." : undefined,
  };
}

/** Validasi satu waktu mulai tertentu (dipakai DI DALAM transaksi setelah lock). */
export async function resolveSlot(
  client: Db,
  q: Omit<AvailabilityQuery, "date"> & { startsAt: Date },
): Promise<{ slot: Slot; timezone: string } | null> {
  const branch = await client.businessBranch.findFirst({ where: { id: q.branchId, businessId: q.businessId, deletedAt: null }, select: { timezone: true } });
  if (!branch) return null;
  const date = dateInZone(q.startsAt, branch.timezone);
  const res = await computeAvailability(client, { ...q, date });
  const slot = res.slots.find((s) => s.startMs === q.startsAt.getTime());
  return slot ? { slot, timezone: res.timezone } : null;
}

export function toSlotDTO(s: Slot, anyStaff: boolean): SlotDTO {
  return {
    startsAt: new Date(s.startMs).toISOString(),
    endsAt: new Date(s.endMs).toISOString(),
    staffId: anyStaff ? null : s.staffId,
    staffName: anyStaff ? null : s.staffName,
    resourceId: null, // internal; server memilih ulang resource saat membuat booking
    spotsLeft: s.spotsLeft,
  };
}

/** Staf yang dapat dipilih pelanggan untuk layanan di cabang tertentu. */
export async function listBookableStaff(businessId: string, branchId: string, serviceId: string) {
  const linked = await db.staffService.count({ where: { serviceId, staff: { businessId, deletedAt: null, isActive: true } } });
  const rows = await db.staffProfile.findMany({
    where: {
      businessId, isActive: true, deletedAt: null,
      OR: [{ branchId: null }, { branchId }],
      ...(linked > 0 ? { services: { some: { serviceId } } } : {}),
    },
    select: { id: true, title: true, user: { select: { profile: { select: { fullName: true, avatarUrl: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({ id: r.id, title: r.title, name: r.user.profile?.fullName ?? "Staf", avatarUrl: r.user.profile?.avatarUrl ?? null }));
}

export { ACTIVE_STATUSES };
