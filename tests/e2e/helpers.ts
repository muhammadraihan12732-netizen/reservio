import { expect, type Page } from "@playwright/test";

/** Akun demo dibuat oleh `npm run db:seed`. Kata sandi dapat diubah lewat SEED_PASSWORD. */
export const PASSWORD = process.env.SEED_PASSWORD ?? "Reservio#Demo2026";
export const ACCOUNTS = {
  admin: "admin@reservio.test",
  owner: "owner@reservio.test",
  staff: "staff1@reservio.test",
  customer: "customer6@reservio.test",
} as const;
export const BUSINESS_SLUG = process.env.E2E_BUSINESS_SLUG ?? "aurora-beauty-studio";

export async function login(page: Page, email: string, redirectTo?: string) {
  await page.goto(redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Kata sandi").fill(PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });
}

/** Logout hanya lewat POST (tombol "Keluar" di menu akun), bukan GET — memang disengaja demi keamanan. */
export async function logout(page: Page) {
  await page.goto("/account");
  await page.getByRole("button", { name: "Menu akun" }).click();
  await page.getByRole("menuitem", { name: /Keluar/ }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Pilih slot jam pertama yang tersedia dalam 14 hari ke depan (berpindah tanggal bila hari itu penuh/libur). */
export async function pickFirstAvailableSlot(page: Page) {
  const dates = page.getByRole("listbox", { name: "Pilih tanggal" }).getByRole("option");
  const count = Math.min(await dates.count(), 14);
  for (let i = 0; i < count; i++) {
    await dates.nth(i).click();
    const slot = page.getByRole("radiogroup", { name: "Pilih jam" }).getByRole("radio").first();
    try {
      await slot.waitFor({ state: "visible", timeout: 4_000 });
      await slot.click();
      return;
    } catch { /* tanggal ini tidak punya slot, coba berikutnya */ }
  }
  throw new Error("Tidak ada slot tersedia dalam 14 hari ke depan — pastikan database sudah di-seed.");
}
