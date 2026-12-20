/**
 * Konfigurasi route eksplisit. Dengan ini struktur folder `app/routes/*`
 * (_auth, _customer, _business, _admin, booking.$slug, api.*) dipetakan
 * persis seperti yang didokumentasikan, tanpa bergantung pada konvensi nama file.
 */
type RouteOptions = { id?: string; index?: boolean; caseSensitive?: boolean };
type DefineRoute = (
  path: string | undefined,
  file: string,
  optionsOrChildren?: RouteOptions | (() => void),
  children?: () => void,
) => void;

export async function appRoutes<Manifest>(defineRoutes: (callback: (route: DefineRoute) => void) => Manifest): Promise<Manifest> {
  return defineRoutes((route) => {
    // ───────── Public website ─────────
    route(undefined, "routes/_public/layout.tsx", { id: "public-layout" }, () => {
      route("", "routes/_public/home.tsx", { index: true, id: "public-home" });
      route("discover", "routes/_public/discover.tsx");
      route("faq", "routes/_public/faq.tsx");
      route("contact", "routes/_public/contact.tsx");
      route("legal/:page", "routes/_public/legal.tsx");
      route("verify/:token", "routes/_public/verify.tsx");
      route("pay/mock/:orderId", "routes/_public/mock-pay.tsx");

      route("booking/:slug", "routes/booking.$slug/layout.tsx", { id: "booking-layout" }, () => {
        route("", "routes/booking.$slug/index.tsx", { index: true, id: "booking-index" });
        route("book/:serviceId", "routes/booking.$slug/book.tsx");
        route("checkout/:bookingId", "routes/booking.$slug/checkout.tsx");
        route("result", "routes/booking.$slug/result.tsx");
      });
    });

    // ───────── Auth ─────────
    route(undefined, "routes/_auth/layout.tsx", { id: "auth-layout" }, () => {
      route("login", "routes/_auth/login.tsx");
      route("register", "routes/_auth/register.tsx");
      route("forgot-password", "routes/_auth/forgot-password.tsx");
      route("reset-password", "routes/_auth/reset-password.tsx");
      route("verify-email", "routes/_auth/verify-email.tsx");
      route("accept-invite", "routes/_auth/accept-invite.tsx");
    });
    route("logout", "routes/_auth/logout.tsx");

    // ───────── Customer dashboard ─────────
    route("account", "routes/_customer/layout.tsx", () => {
      route("", "routes/_customer/index.tsx", { index: true, id: "customer-index" });
      route("bookings", "routes/_customer/bookings.tsx");
      route("bookings/:id", "routes/_customer/booking-detail.tsx");
      route("calendar", "routes/_customer/calendar.tsx");
      route("payments", "routes/_customer/payments.tsx");
      route("invoices", "routes/_customer/invoices.tsx");
      route("notifications", "routes/_customer/notifications.tsx");
      route("reviews", "routes/_customer/reviews.tsx");
      route("profile", "routes/_customer/profile.tsx");
    });

    // ───────── Business dashboard ─────────
    route("business/new", "routes/_business/new.tsx");
    route("business/switch", "routes/_business/switch.tsx");
    route("business", "routes/_business/layout.tsx", () => {
      route("", "routes/_business/index.tsx", { index: true, id: "business-index" });
      route("bookings", "routes/_business/bookings.tsx");
      route("bookings/:id", "routes/_business/booking-detail.tsx");
      route("calendar", "routes/_business/calendar.tsx");
      route("services", "routes/_business/services.tsx");
      route("branches", "routes/_business/branches.tsx");
      route("staff", "routes/_business/staff.tsx");
      route("schedule", "routes/_business/schedule.tsx");
      route("customers", "routes/_business/customers.tsx");
      route("customers/:id", "routes/_business/customer-detail.tsx");
      route("payments", "routes/_business/payments.tsx");
      route("promotions", "routes/_business/promotions.tsx");
      route("analytics", "routes/_business/analytics.tsx");
      route("reports", "routes/_business/reports.tsx");
      route("reviews", "routes/_business/reviews.tsx");
      route("checkin", "routes/_business/checkin.tsx");
      route("settings", "routes/_business/settings.tsx");
      route("subscription", "routes/_business/subscription.tsx");
    });

    // ───────── Super admin ─────────
    route("admin", "routes/_admin/layout.tsx", () => {
      route("", "routes/_admin/index.tsx", { index: true, id: "admin-index" });
      route("businesses", "routes/_admin/businesses.tsx");
      route("users", "routes/_admin/users.tsx");
      route("subscriptions", "routes/_admin/subscriptions.tsx");
      route("transactions", "routes/_admin/transactions.tsx");
      route("analytics", "routes/_admin/analytics.tsx");
      route("reviews", "routes/_admin/reviews.tsx");
      route("audit-logs", "routes/_admin/audit-logs.tsx");
      route("settings", "routes/_admin/settings.tsx");
      route("health", "routes/_admin/health.tsx");
    });

    // ───────── Webhooks & resource routes ─────────
    route("api/webhooks/midtrans", "routes/api.webhooks/midtrans.ts");
    route("api/resources/availability", "routes/api.resources/availability.ts");
    route("api/resources/upload", "routes/api.resources/upload.ts");
    route("uploads/*", "routes/api.resources/uploads.ts");
    route("api/resources/export", "routes/api.resources/export.ts");
    route("api/resources/qr/:token", "routes/api.resources/qr.ts");
    route("api/resources/invoice/:id", "routes/api.resources/invoice.ts");
    route("api/resources/notifications", "routes/api.resources/notifications.ts");
    route("api/resources/calendar-events", "routes/api.resources/calendar-events.ts");
    route("api/resources/theme", "routes/api.resources/theme.ts");
    route("api/resources/cron/:task", "routes/api.resources/cron.ts");
    route("api/health", "routes/api.resources/health.ts");
    // upgrade v5: metrics diagnostik (Super Admin only)
    route("api/resources/metrics", "routes/api.resources/metrics.ts");
  });
}
