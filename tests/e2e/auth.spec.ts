import { expect, test } from "@playwright/test";
import { ACCOUNTS, login, logout, PASSWORD } from "./helpers";

test.describe("autentikasi & hak akses", () => {
  test("login salah menampilkan pesan error generik (tanpa membocorkan akun)", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.customer);
    await page.getByLabel("Kata sandi").fill("SalahTotal-123");
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("halaman terproteksi mengarahkan tamu ke login dengan redirectTo", async ({ page }) => {
    await page.goto("/account/bookings");
    await expect(page).toHaveURL(/\/login\?redirectTo=/);
    await page.goto("/business");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });

  test("pelanggan masuk ke dashboard pelanggan, tidak bisa membuka /business maupun /admin", async ({ page }) => {
    await login(page, ACCOUNTS.customer);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/account/);
    for (const p of ["/business", "/admin"]) {
      const res = await page.goto(p);
      const blocked = (res?.status() ?? 0) >= 400 || !new URL(page.url()).pathname.startsWith(p);
      expect(blocked, `${p} seharusnya tidak dapat diakses pelanggan`).toBeTruthy();
    }
    await logout(page);
  });

  test("pemilik bisnis dapat membuka dashboard bisnis", async ({ page }) => {
    await login(page, ACCOUNTS.owner);
    await page.goto("/business");
    await expect(page).toHaveURL(/\/business/);
    await page.goto("/business/bookings");
    await expect(page.getByRole("heading", { name: /booking/i }).first()).toBeVisible();
    await logout(page);
  });

  test("super admin dapat membuka panel admin", async ({ page }) => {
    await login(page, ACCOUNTS.admin);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin/);
    await logout(page);
  });

  test("registrasi akun baru dengan validasi sisi server", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Nama lengkap").fill("Penguji E2E");
    await page.getByLabel("Email").fill(`e2e-${Date.now()}@example.test`);
    await page.getByLabel("Kata sandi", { exact: true }).fill("lemah"); // terlalu pendek / tanpa angka
    await page.getByLabel("Ulangi kata sandi").fill("lemah");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Buat akun" }).click();
    await expect(page).toHaveURL(/\/register/); // tetap di halaman, ada pesan error dari server
    void PASSWORD;
  });
});
