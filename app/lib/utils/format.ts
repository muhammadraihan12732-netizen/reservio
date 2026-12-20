import { DateTime } from "luxon";

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

export function formatRupiah(amount: number | null | undefined): string {
  return rupiah.format(amount ?? 0);
}

export function formatCompactNumber(n: number): string {
  return compact.format(n);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat("id-ID").format(n);
}

type DateInput = string | Date;

function toDT(input: DateInput, tz: string) {
  const dt = typeof input === "string" ? DateTime.fromISO(input) : DateTime.fromJSDate(input);
  return dt.setZone(tz).setLocale("id");
}

export function formatDateTime(input: DateInput, tz = "Asia/Jakarta"): string {
  return toDT(input, tz).toFormat("d LLL yyyy, HH:mm");
}

export function formatDate(input: DateInput, tz = "Asia/Jakarta"): string {
  return toDT(input, tz).toFormat("EEE, d LLL yyyy");
}

export function formatShortDate(input: DateInput, tz = "Asia/Jakarta"): string {
  return toDT(input, tz).toFormat("d LLL yyyy");
}

export function formatTime(input: DateInput, tz = "Asia/Jakarta"): string {
  return toDT(input, tz).toFormat("HH:mm");
}

export function formatTimeRange(start: DateInput, end: DateInput, tz = "Asia/Jakarta"): string {
  return `${formatTime(start, tz)} – ${formatTime(end, tz)}`;
}

export function formatRelative(input: DateInput): string {
  const dt = typeof input === "string" ? DateTime.fromISO(input) : DateTime.fromJSDate(input);
  return dt.setLocale("id").toRelative() ?? "";
}

export function formatDuration(min: number): string {
  if (min < 60) return `${min} menit`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} jam ${m} menit` : `${h} jam`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Nilai untuk <input type="datetime-local"> pada zona waktu tertentu. */
export function toDateTimeLocal(input: DateInput, tz = "Asia/Jakarta"): string {
  return toDT(input, tz).toFormat("yyyy-LL-dd'T'HH:mm");
}

export const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;
