import { expect, test } from "@playwright/test";
import { ACCOUNTS, BUSINESS_SLUG, login, pickFirstAvailableSlot } from "./helpers";

/**
 * Alur utama pelanggan end-to-end. Memerlukan: database ter-seed dan PAYMENT_PROVIDER=mock
 * (provider mock DIBLOKIR di production, sehingga tes ini hanya berjalan di lingkungan dev/test).
 */
test.describe("alur booking pelanggan", () => {
  test("layanan berbayar penuh: pilih slot → checkout → bayar (mock) → booking terkonfirmasi", async ({ page }) => {
    await login(page, ACCOUNTS.customer);
    await page.goto(`/booking/${BUSINESS_SLUG}`);

    // Layanan "Creambath & Pijat Kepala" berbayar penuh (lihat prisma/seed.ts)
    const card = page.locator("div", { hasText: "Creambath & Pijat Kepala" }).filter({ has: page.getByRole("link", { name: "Pesan" }) }).last();
    await card.getByRole("link", { name: "Pesan" }).click();
    await expect(page).toHaveURL(/\/book\//);

    await pickFirstAvailableSlot(page);
    await page.getByRole("button", { name: /Lanjut ke pembayaran/ }).click();

    await expect(page).toHaveURL(/\/checkout\//);
    await page.getByRole("button", { name: /Bayar sekarang|Lanjutkan pembayaran/ }).click();

    // Halaman simulasi pembayaran (hanya ada pada provider mock)
    await expect(page).toHaveURL(/\/pay\/mock\//);
    await page.getByRole("button", { name: "Bayar (berhasil)" }).click();

    await expect(page).toHaveURL(/\/result/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/berhasil|terkonfirmasi|dikonfirmasi/i);
    await page.getByRole("link", { name: "Lihat detail booking" }).click();
    await expect(page).toHaveURL(/\/account\/bookings\//);
  });

  test("pembayaran ditolak → booking tetap menunggu, slot belum dikonfirmasi", async ({ page }) => {
    await login(page, ACCOUNTS.customer);
    await page.goto(`/booking/${BUSINESS_SLUG}`);
    const card = page.locator("div", { hasText: "Facial Brightening" }).filter({ has: page.getByRole("link", { name: "Pesan" }) }).last();
    await card.getByRole("link", { name: "Pesan" }).click();
    await pickFirstAvailableSlot(page);
    await page.getByRole("button", { name: /Lanjut ke pembayaran/ }).click();
    await page.getByRole("button", { name: /Bayar sekarang|Lanjutkan pembayaran/ }).click();
    await page.getByRole("button", { name: "Tolak pembayaran" }).click();
    await expect(page).toHaveURL(/\/(result|checkout)/);
    await expect(page.getByText(/terkonfirmasi|dikonfirmasi/i)).toHaveCount(0);
  });

  test("tamu yang mencoba memesan diarahkan masuk lebih dulu", async ({ page }) => {
    await page.goto(`/booking/${BUSINESS_SLUG}`);
    await page.getByRole("link", { name: "Pesan" }).first().click();
    await expect(page.getByRole("link", { name: "Masuk untuk memesan" })).toBeVisible();
  });

  test("pelanggan melihat booking di dashboard dan dapat membuka kalender", async ({ page }) => {
    await login(page, ACCOUNTS.customer);
    await page.goto("/account/bookings");
    await expect(page.getByRole("heading", { name: /booking/i }).first()).toBeVisible();
    await page.goto("/account/calendar");
    await expect(page.locator(".fc")).toBeVisible({ timeout: 15_000 });
  });
});
