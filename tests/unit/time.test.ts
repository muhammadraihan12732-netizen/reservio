import { describe, expect, it } from "vitest";
import { addDaysToDate, dateInZone, hhmmToMinutes, isValidTimezone, localDayBounds, localTimeToMs, TIME_RE, DATE_RE } from "~/lib/utils/time";

describe("zona waktu & batas hari", () => {
  it("jam lokal WIB = UTC+7", () => {
    expect(new Date(localTimeToMs("2026-03-10", "09:00", "Asia/Jakarta")).toISOString()).toBe("2026-03-10T02:00:00.000Z");
    expect(new Date(localTimeToMs("2026-03-10", "09:00", "Asia/Makassar")).toISOString()).toBe("2026-03-10T01:00:00.000Z");
    expect(new Date(localTimeToMs("2026-03-10", "09:00", "Asia/Jayapura")).toISOString()).toBe("2026-03-10T00:00:00.000Z");
  });
  it("batas hari 24 jam dan hari dalam seminggu (0=Minggu)", () => {
    const b = localDayBounds("2026-11-15", "Asia/Jakarta"); // Minggu
    expect(b.dayOfWeek).toBe(0);
    expect(b.end - b.start).toBe(24 * 3_600_000);
    expect(localDayBounds("2026-11-16", "Asia/Jakarta").dayOfWeek).toBe(1);
    expect(localDayBounds("2026-11-21", "Asia/Jakarta").dayOfWeek).toBe(6);
  });
  it("tanggal di zona berbeda untuk instan yang sama", () => {
    const ms = Date.UTC(2026, 0, 1, 20, 0); // 20:00 UTC
    expect(dateInZone(ms, "UTC")).toBe("2026-01-01");
    expect(dateInZone(ms, "Asia/Jakarta")).toBe("2026-01-02");
  });
  it("menolak tanggal/waktu tidak valid", () => {
    expect(() => localDayBounds("bukan-tanggal", "Asia/Jakarta")).toThrow();
    expect(() => localTimeToMs("2026-02-30", "09:00", "Asia/Jakarta")).toThrow();
  });
  it("addDaysToDate melewati batas bulan/tahun", () => {
    expect(addDaysToDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDate("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("hhmmToMinutes & validasi format", () => {
    expect(hhmmToMinutes("09:30")).toBe(570);
    expect(TIME_RE.test("24:00")).toBe(false);
    expect(TIME_RE.test("23:59")).toBe(true);
    expect(DATE_RE.test("2026-1-1")).toBe(false);
  });
  it("isValidTimezone", () => {
    expect(isValidTimezone("Asia/Jakarta")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
  });
});
