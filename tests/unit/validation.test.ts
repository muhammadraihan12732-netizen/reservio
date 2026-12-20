import { describe, expect, it } from "vitest";
import { emptyToUndefined, fail, success, zCheckbox, zId, zPage, zPhone, zRupiah, zStringArray } from "~/lib/validation/common";
import { interpolate, escapeHtml } from "~/lib/utils/html";
import { initials, slugify } from "~/lib/utils/format";

describe("validator bersama", () => {
  it("zCheckbox: hanya on/true yang bernilai true", () => {
    expect(zCheckbox.parse("on")).toBe(true);
    expect(zCheckbox.parse("true")).toBe(true);
    expect(zCheckbox.parse(undefined)).toBe(false);
    expect(zCheckbox.parse("false")).toBe(false);
  });
  it("zRupiah: bilangan bulat non-negatif", () => {
    expect(zRupiah.parse("85000")).toBe(85_000);
    expect(zRupiah.safeParse("-1").success).toBe(false);
    expect(zRupiah.safeParse("10.5").success).toBe(false);
    expect(zRupiah.safeParse("abc").success).toBe(false);
  });
  it("zId harus UUID", () => {
    expect(zId.safeParse("bukan-uuid").success).toBe(false);
    expect(zId.safeParse("00000000-0000-4000-8000-000000000000").success).toBe(true);
  });
  it("zPage jatuh ke 1 bila tidak valid", () => {
    expect(zPage.parse("3")).toBe(3);
    expect(zPage.parse("0")).toBe(1);
    expect(zPage.parse("abc")).toBe(1);
  });
  it("zStringArray selalu array", () => {
    expect(zStringArray.parse(undefined)).toEqual([]);
    expect(zStringArray.parse("a")).toEqual(["a"]);
    expect(zStringArray.parse(["a", "b"])).toEqual(["a", "b"]);
  });
  it("zPhone menolak huruf dan terlalu pendek", () => {
    expect(zPhone.safeParse("0812-3456-7890").success).toBe(true);
    expect(zPhone.safeParse("abc").success).toBe(false);
    expect(zPhone.safeParse("123").success).toBe(false);
  });
  it("emptyToUndefined, success, fail", () => {
    expect(emptyToUndefined("  ")).toBeUndefined();
    expect(emptyToUndefined("x")).toBe("x");
    expect(success("ok")).toEqual({ ok: true, message: "ok" });
    expect(fail("gagal", { a: "b" })).toEqual({ ok: false, error: "gagal", fieldErrors: { a: "b" } });
  });
});

describe("html & template", () => {
  it("escapeHtml mencegah injeksi", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe("&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
    expect(escapeHtml(null)).toBe("");
  });
  it("interpolate mengganti variabel, mengosongkan yang hilang, dan meng-escape bila diminta", () => {
    expect(interpolate("Halo {{ name }}, {{x}}!", { name: "Ani" })).toBe("Halo Ani, !");
    expect(interpolate("{{n}}", { n: "<b>" }, true)).toBe("&lt;b&gt;");
    expect(interpolate("{{n}}", { n: "<b>" })).toBe("<b>");
  });
});

describe("util format", () => {
  it("slugify", () => {
    expect(slugify("Aurora Beauty Studio!")).toBe("aurora-beauty-studio");
    expect(slugify("Kafé  Ünik / 24")).toBe("cafe-unik-24".replace("cafe", "kafe"));
    expect(slugify("---")).toBe("");
  });
  it("initials", () => {
    expect(initials("Muhammad Raihan")).toBe("MR");
    expect(initials("budi")).toBe("B");
  });
});
