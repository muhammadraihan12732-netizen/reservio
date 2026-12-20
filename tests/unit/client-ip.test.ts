import { describe, expect, it } from "vitest";
import { pickClientIp } from "~/lib/utils/client-ip";

describe("pickClientIp", () => {
  it("satu proxy tepercaya → entri paling kanan (yang ditambahkan proxy), bukan yang dikirim klien", () => {
    expect(pickClientIp("6.6.6.6, 203.0.113.7", null, 1)).toBe("203.0.113.7");
  });
  it("klien memalsukan header → tetap IP asli dari proxy", () => {
    expect(pickClientIp("1.2.3.4, 5.6.7.8, 203.0.113.7", null, 1)).toBe("203.0.113.7");
  });
  it("dua proxy tepercaya → entri kedua dari kanan", () => {
    expect(pickClientIp("6.6.6.6, 203.0.113.7, 10.0.0.2", null, 2)).toBe("203.0.113.7");
  });
  it("daftar lebih pendek dari jumlah proxy → entri pertama, tidak error", () => {
    expect(pickClientIp("203.0.113.7", null, 3)).toBe("203.0.113.7");
  });
  it("tanpa X-Forwarded-For → x-real-ip, lalu 'unknown'", () => {
    expect(pickClientIp(null, "198.51.100.9", 1)).toBe("198.51.100.9");
    expect(pickClientIp(null, null, 1)).toBe("unknown");
    expect(pickClientIp("", "", 1)).toBe("unknown");
  });
  it("tanpa proxy (0) → header diabaikan seluruhnya", () => {
    expect(pickClientIp("6.6.6.6", "7.7.7.7", 0)).toBe("direct");
  });
});
