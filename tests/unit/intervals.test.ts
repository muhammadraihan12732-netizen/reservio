import { describe, expect, it } from "vitest";
import { intersectIntervals, mergeIntervals, overlaps, subtractIntervals } from "~/lib/utils/intervals";

const I = (s: number, e: number) => ({ start: s, end: e });

describe("overlaps (setengah terbuka)", () => {
  it("interval yang hanya bersentuhan tidak bertabrakan", () => {
    expect(overlaps(0, 10, 10, 20)).toBe(false);
    expect(overlaps(10, 20, 0, 10)).toBe(false);
  });
  it("mendeteksi tumpang tindih", () => {
    expect(overlaps(0, 10, 9, 20)).toBe(true);
    expect(overlaps(0, 100, 40, 50)).toBe(true);
  });
});

describe("mergeIntervals", () => {
  it("menggabungkan yang tumpang tindih atau bersambung", () => {
    expect(mergeIntervals([I(5, 8), I(0, 3), I(3, 5), I(20, 30)])).toEqual([I(0, 8), I(20, 30)]);
  });
  it("membuang interval kosong/terbalik dan tidak memutasi input", () => {
    const input = [I(5, 5), I(9, 2), I(1, 2)];
    expect(mergeIntervals(input)).toEqual([I(1, 2)]);
    expect(input[0]).toEqual(I(5, 5));
  });
});

describe("intersectIntervals", () => {
  it("irisan dua daftar", () => {
    expect(intersectIntervals([I(0, 10), I(20, 30)], [I(5, 25)])).toEqual([I(5, 10), I(20, 25)]);
  });
  it("kosong bila tidak beririsan", () => {
    expect(intersectIntervals([I(0, 5)], [I(5, 10)])).toEqual([]);
  });
});

describe("subtractIntervals", () => {
  it("memotong bagian tengah", () => {
    expect(subtractIntervals([I(0, 100)], [I(40, 60)])).toEqual([I(0, 40), I(60, 100)]);
  });
  it("memotong beberapa bagian & di tepi", () => {
    expect(subtractIntervals([I(0, 100)], [I(-10, 10), I(30, 40), I(90, 200)])).toEqual([I(10, 30), I(40, 90)]);
  });
  it("habis bila seluruhnya tertutup", () => {
    expect(subtractIntervals([I(10, 20)], [I(0, 100)])).toEqual([]);
  });
  it("tidak berubah bila tidak ada pemotong", () => {
    expect(subtractIntervals([I(10, 20)], [])).toEqual([I(10, 20)]);
  });
  it("hasil tidak pernah tumpang tindih dengan pemotong", () => {
    const out = subtractIntervals([I(0, 1000)], [I(100, 200), I(150, 400), I(900, 950)]);
    for (const o of out) for (const c of [I(100, 400), I(900, 950)]) expect(overlaps(o.start, o.end, c.start, c.end)).toBe(false);
  });
});
