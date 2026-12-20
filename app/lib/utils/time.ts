import { DateTime } from "luxon";

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Awal dan akhir hari lokal (epoch ms) untuk tanggal "YYYY-MM-DD" pada zona waktu tertentu. */
export function localDayBounds(date: string, tz: string): { start: number; end: number; dayOfWeek: number } {
  const start = DateTime.fromISO(date, { zone: tz }).startOf("day");
  if (!start.isValid) throw new Error(`Tanggal tidak valid: ${date}`);
  const end = start.plus({ days: 1 }).startOf("day");
  // luxon: 1=Senin … 7=Minggu → 0=Minggu … 6=Sabtu
  return { start: start.toMillis(), end: end.toMillis(), dayOfWeek: start.weekday % 7 };
}

/** Jam lokal "HH:mm" pada tanggal "YYYY-MM-DD" → epoch ms. */
export function localTimeToMs(date: string, hhmm: string, tz: string): number {
  const dt = DateTime.fromISO(`${date}T${hhmm}`, { zone: tz });
  if (!dt.isValid) throw new Error(`Waktu tidak valid: ${date} ${hhmm}`);
  return dt.toMillis();
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function dateInZone(ms: number | Date, tz: string): string {
  const dt = typeof ms === "number" ? DateTime.fromMillis(ms) : DateTime.fromJSDate(ms);
  return dt.setZone(tz).toISODate()!;
}

export function todayInZone(tz: string): string {
  return DateTime.now().setZone(tz).toISODate()!;
}

export function addDaysToDate(date: string, days: number): string {
  return DateTime.fromISO(date).plus({ days }).toISODate()!;
}

export function isValidTimezone(tz: string): boolean {
  return DateTime.local().setZone(tz).isValid;
}
