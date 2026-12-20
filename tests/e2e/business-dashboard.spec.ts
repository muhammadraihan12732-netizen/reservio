import { expect, test } from "@playwright/test";
import { ACCOUNTS, login } from "./helpers";

test.describe("dashboard bisnis (pemilik)", () => {
  test.beforeEach(async ({ page }) => { await login(page, ACCOUNTS.owner); });

  const pages = ["", "/bookings", "/calendar", "/services", "/branches", "/staff", "/schedule", "/customers", "/payments", "/promotions", "/analytics", "/reports", "/reviews", "/checkin", "/settings", "/subscription"];
  for (const p of pages) {
    test(`/business${p} dapat dibuka tanpa error server`, async ({ page }) => {
      const res = await page.goto(`/business${p}`);
      expect(res?.status()).toBeLessThan(400);
      await expect(page.getByText(/terjadi kesalahan|something went wrong/i)).toHaveCount(0);
    });
  }

  test("ekspor laporan CSV mengembalikan berkas", async ({ page }) => {
    const res = await page.request.get("/api/resources/export?type=bookings&format=csv");
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["content-type"]).toContain("csv");
  });
});

test.describe("panel super admin", () => {
  test.beforeEach(async ({ page }) => { await login(page, ACCOUNTS.admin); });
  for (const p of ["", "/businesses", "/users", "/subscriptions", "/transactions", "/analytics", "/reviews", "/audit-logs", "/settings", "/health"]) {
    test(`/admin${p} dapat dibuka`, async ({ page }) => {
      const res = await page.goto(`/admin${p}`);
      expect(res?.status()).toBeLessThan(400);
    });
  }
});
