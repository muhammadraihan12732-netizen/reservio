/**
 * Helper query: parsing angka/boolean/CSV, validasi rentang tanggal,
 * serta pembentukan metadata paginasi yang konsisten untuk API v5.
 */

export type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
};

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function parseIntParam(value: string | null | undefined, fallback: number, min: number, max: number): number {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clampInt(n, min, max);
}

export function parseNumberParam(value: string | null | undefined, fallback: number | null, min: number, max: number): number | null {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function parseBoolParam(value: string | null | undefined): boolean | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const v = String(value).toLowerCase();
  if (["1", "true", "yes", "ya"].includes(v)) return true;
  if (["0", "false", "no", "tidak"].includes(v)) return false;
  return undefined;
}

/** Parse daftar CSV (mis. `types=bookings,reviews`) dengan whitelist dan batas jumlah. */
export function parseCsvParam<T extends string>(value: string | null | undefined, allowed: readonly T[], maxItems = 10): T[] {
  if (!value) return [];
  const set = new Set<string>(allowed as readonly string[]);
  const out: T[] = [];
  for (const raw of value.split(",")) {
    const v = raw.trim();
    if (set.has(v) && !out.includes(v as T)) out.push(v as T);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Validasi tanggal format YYYY-MM-DD dan kembalikan Date UTC tengah malam. */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

export function formatDateOnly(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export type DateRangeResult =
  | { ok: true; from: Date | null; to: Date | null; fromDate: string | null; toDate: string | null }
  | { ok: false; code: "INVALID_FROM" | "INVALID_TO" | "RANGE_REVERSED" | "RANGE_TOO_WIDE"; message: string };

export const MAX_RANGE_DAYS = 366;

/** Validasi rentang `from`..`to` (YYYY-MM-DD), termasuk urutan dan lebar maksimum. */
export function validateDateRange(fromRaw: string | null | undefined, toRaw: string | null | undefined, maxDays = MAX_RANGE_DAYS): DateRangeResult {
  let from: Date | null = null;
  let to: Date | null = null;
  if (fromRaw) {
    from = parseDateOnly(fromRaw);
    if (!from) return { ok: false, code: "INVALID_FROM", message: "Tanggal 'from' harus berformat YYYY-MM-DD." };
  }
  if (toRaw) {
    to = parseDateOnly(toRaw);
    if (!to) return { ok: false, code: "INVALID_TO", message: "Tanggal 'to' harus berformat YYYY-MM-DD." };
  }
  if (from && to) {
    if (from.getTime() > to.getTime()) return { ok: false, code: "RANGE_REVERSED", message: "'to' tidak boleh lebih awal dari 'from'." };
    const spanDays = Math.floor((to.getTime() - from.getTime()) / 86_400_000);
    if (spanDays > maxDays) return { ok: false, code: "RANGE_TOO_WIDE", message: `Rentang tanggal maksimal ${maxDays} hari.` };
  }
  return { ok: true, from, to, fromDate: from ? formatDateOnly(from) : null, toDate: to ? formatDateOnly(to) : null };
}

/** Batas atas inklusif untuk tanggal `to` (akhir hari). */
export function endOfDayUtc(date: Date): Date {
  return new Date(date.getTime() + 86_400_000 - 1);
}

export function buildPaginationMeta(total: number, page: number, pageSize: number): PaginationMeta {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(Math.max(0, total) / safeSize));
  const safePage = clampInt(page, 1, totalPages);
  return { page: safePage, pageSize: safeSize, total: Math.max(0, total), totalPages, hasPrev: safePage > 1, hasNext: safePage < totalPages };
}

export function paginateArray<T>(items: T[], page: number, pageSize: number): { items: T[]; meta: PaginationMeta } {
  const meta = buildPaginationMeta(items.length, page, pageSize);
  const start = (meta.page - 1) * meta.pageSize;
  return { items: items.slice(start, start + meta.pageSize), meta };
}

/** Memilih hari (1..90) untuk ringkasan. */
export function parseDays(value: string | null | undefined): number {
  return parseIntParam(value, 30, 1, 90);
}

/** Parse rentang preset (7d/30d/90d/custom) menjadi `from`/`to` YYYY-MM-DD. */
export function presetRange(days: number, now = new Date()): { from: string; to: string } {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = new Date(to.getTime() - Math.max(0, days - 1) * 86_400_000);
  return { from: formatDateOnly(from), to: formatDateOnly(to) };
}

/** Selisih persentase untuk tren (null jika pembanding 0). */
export function trendPercent(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
