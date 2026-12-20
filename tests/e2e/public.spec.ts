import { expect, test } from "@playwright/test";
import { BUSINESS_SLUG } from "./helpers";

test.describe("situs publik", () => {
  test("landing page tampil dengan CTA utama", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /masuk/i }).first()).toBeVisible();
  });

  test("halaman jelajah bisnis memuat daftar", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByRole("link", { name: /Aurora Beauty Studio/i }).first()).toBeVisible();
  });

  test("profil bisnis publik menampilkan layanan dan tombol pesan", async ({ page }) => {
    await page.goto(`/booking/${BUSINESS_SLUG}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Aurora");
    await expect(page.getByRole("link", { name: "Pesan" }).first()).toBeVisible();
  });

  test("slug yang tidak ada → 404 yang ramah, bukan crash", async ({ page }) => {
    const res = await page.goto("/booking/bisnis-yang-tidak-ada-xyz");
    expect(res?.status()).toBe(404);
  });

  test("FAQ & kontak dapat dibuka", async ({ page }) => {
    for (const p of ["/faq", "/contact", "/legal/terms", "/legal/privacy"]) {
      const res = await page.goto(p);
      expect(res?.status(), p).toBeLessThan(400);
    }
  });

  test("health check", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
  });
});
