import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, generateReference, hashPassword, randomToken, safeEqual, sha256, totpAt, verifyPassword, verifyTotp } from "~/lib/utils/crypto.server";

describe("hash & token", () => {
  it("sha256 vektor uji standar", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("randomToken unik dan url-safe", () => {
    const a = randomToken(), b = randomToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
  it("generateReference berformat RSV-XXXXXXXX tanpa karakter ambigu", () => {
    for (let i = 0; i < 200; i++) expect(generateReference()).toMatch(/^RSV-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
  });
});

describe("kata sandi (scrypt)", () => {
  it("hash berbeda tiap pemanggilan, verifikasi benar/salah", async () => {
    const h1 = await hashPassword("Kata-Sandi-Rahasia-1");
    const h2 = await hashPassword("Kata-Sandi-Rahasia-1");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("Kata-Sandi-Rahasia-1", h1)).toBe(true);
    expect(await verifyPassword("salah", h1)).toBe(false);
  });
  it("menolak format hash tak dikenal", async () => {
    expect(await verifyPassword("x", "bcrypt$abc")).toBe(false);
    expect(await verifyPassword("x", "")).toBe(false);
  });
});

describe("TOTP (RFC 6238)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890", "ascii"));
  it("base32 bolak-balik", () => {
    expect(base32Decode(secret).toString("ascii")).toBe("12345678901234567890");
  });
  it("vektor uji RFC 6238 (SHA-1, 8 digit) pada T=59 dan T=1111111109", () => {
    expect(totpAt(secret, 59_000, 30, 8)).toBe("94287082");
    expect(totpAt(secret, 1_111_111_109_000, 30, 8)).toBe("07081804");
  });
  it("verifyTotp menerima jendela ±1 langkah, menolak di luar itu dan format salah", () => {
    const now = 1_700_000_000_000;
    const code = totpAt(secret, now);
    expect(verifyTotp(secret, code, now)).toBe(true);
    expect(verifyTotp(secret, code, now + 30_000)).toBe(true);
    expect(verifyTotp(secret, code, now + 120_000)).toBe(false);
    expect(verifyTotp(secret, "12345", now)).toBe(false);
    expect(verifyTotp(secret, "abcdef", now)).toBe(false);
  });
});
