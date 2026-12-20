# Changelog

Semua perubahan penting pada proyek ini didokumentasikan di file ini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.0.0/).

---

## [5.0.0] — 2026-12-19

### Ditambahkan — Backend

- **`app/lib/upgrade/api.server.ts`** — Wrapper standar resource route: request-id, rate limit, structured log, security headers, error handling konsisten
- **`app/lib/upgrade/logger.server.ts`** — Structured logging ring buffer 400 entri (level debug/info/warn/error, tanpa PII)
- **`app/lib/upgrade/cache.ts`** — `TtlLruCache` in-process: LRU eviction, TTL per-entry, stats, `wrap()` async
- **`app/lib/upgrade/event-queue.ts`** — `InMemoryEventQueue` antrian event in-process dengan drain FIFO
- **`app/lib/upgrade/fuzzy-search.ts`** — Fuzzy search multi-field: edit distance, subsequence, highlight segmen, suggestions
- **`app/lib/upgrade/query.ts`** — Parser query param, validasi date range, `buildPaginationMeta`, `trendPercent`
- **`app/lib/upgrade/sanitize.ts`** — Sanitasi XSS/injection/prototype pollution, `inspectPayload`, `redactSecrets`
- **`app/lib/upgrade/security-headers.ts`** — Security headers: X-Frame, X-Content-Type, Origin-Agent-Cluster, Permissions-Policy
- **`app/lib/upgrade/csrf.server.ts`** — CSRF double-submit cookie + HMAC SHA-256 + timing-safe compare
- **`app/lib/upgrade/metrics.server.ts`** — Counter, gauge, histogram in-process + `measureAsync` wrapper
- **`app/lib/upgrade/search.server.ts`** — Prisma search builder: `buildOrSearch`, `buildPaginate`, `fuzzyFilterItems`
- **`app/lib/upgrade/audit-trail.server.ts`** — Audit trail non-blocking dengan IP/UA/endpoint context
- **`app/lib/upgrade/response-helpers.server.ts`** — `redirectWithFlash`, `secureJson`, `tryCatchAction`, `safeErrorResponse`
- **`app/routes/api.resources/metrics.ts`** — Endpoint `/api/resources/metrics` khusus Super Admin

### Ditambahkan — Frontend

- **`app/components/shared/page-transition.tsx`** — `PageTransition`, `SectionTransition`, `CardGrid`, `StaggerItem`, `RevealSection`
- **`app/components/shared/progress-bar.tsx`** — Top loading bar state machine 4 fase, murni CSS transition
- **`app/components/shared/live-search.tsx`** — Input cari debounce + autocomplete dropdown + keyboard navigation
- **`app/components/shared/media-gallery.tsx`** — Galeri foto interaktif + lightbox keyboard/swipe + `LazyImage`
- **`app/components/shared/tooltip.tsx`** — Tooltip React 4 posisi, animasi scale, tanpa dependensi eksternal
- **`app/components/shared/accordion.tsx`** — Accordion animasi CSS max-height, mode single/multi
- **`public/js/upgrade-interactive.js`** — Scroll-reveal, ripple, back-to-top FAB, scroll progress, keyboard shortcut `/`, lightbox, lazy-image, count-up, card tilt

### Diperluas (Backward-Compatible)

- **`app/styles/app.css`** — Keyframes baru, glassmorphism, tooltip CSS, mobile bottom nav, responsive 320px→1440px
- **`app/routes/_public/home.tsx`** — Hero baru dengan statistik platform, section cara kerja, mock dashboard card
- **`app/routes/_public/layout.tsx`** — Mobile fullscreen menu, hamburger button, footer dengan social links
- **`app/root.tsx`** — Preload + defer script upgrade-interactive.js
- **`app/lib/db.server.ts`** — `withRetry()`, `dbHealthCheck()`
- **`app/lib/rate-limit.server.ts`** — `rateLimitUser()`, `rateLimitStats()`, type `RateLimitResult`
- **`app/routes/api.resources/health.ts`** — Detail latency DB, memory, queue stats di development
- **`app/jobs/worker.server.ts`** — Stats per-task, graceful shutdown 10 detik, signal `SIGUSR2`
- **`app/components/shared/page-header.tsx`** — `PageHeaderAdvanced` dengan breadcrumb + badge + animasi
- **`app/components/shared/filter-bar.tsx`** — `FilterBarAdvanced` dengan sort + indikator jumlah filter aktif
- **`app/components/shared/stat-card.tsx`** — Prop `trend`, `loading` skeleton, `onClick` clickable
- **`app/components/shared/empty-state.tsx`** — Prop `size`, action object, animasi fade-in
- **`app/components/dashboard/app-shell.tsx`** — `ProgressBar` terintegrasi + mobile bottom navigation
- **`app/components/dashboard/charts.tsx`** — Prop `loading`, `animationDuration`, `LineChart` baru, `RingGauge` trend
- **`routes.config.ts`** — Route `/api/resources/metrics` ditambahkan

---

## [1.0.0] — 2026-11-28

### Rilis Awal

- Platform SaaS multi-tenant untuk bisnis berbasis jadwal
- Mesin booking anti double-booking (advisory lock + exclusion constraint PostgreSQL)
- Pembayaran Midtrans Snap + mock provider + webhook idempoten SHA-512
- RBAC berbasis permission di database, isolasi tenant per query
- Dashboard pelanggan, bisnis, dan super admin
- Notifikasi email/WhatsApp, QR check-in, ekspor CSV/Excel/PDF
- Background worker dengan advisory lock
- Vitest unit test + integrasi + Playwright e2e
- Docker + Docker Compose deployment
