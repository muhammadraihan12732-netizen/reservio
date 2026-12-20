/**
 * Setup global Vitest: menyiapkan env SEBELUM modul aplikasi dimuat (env.server.ts memvalidasi saat import).
 * Test integrasi memakai TEST_DATABASE_URL — JANGAN arahkan ke database yang berisi data nyata.
 */
process.env.NODE_ENV = "test";
process.env.SESSION_SECRET ||= "test-only-session-secret-0123456789abcdef";
process.env.APP_URL ||= "http://localhost:3000";
process.env.PAYMENT_PROVIDER = "mock";
process.env.MIDTRANS_SERVER_KEY ||= "SB-Mid-server-test-key";
process.env.CRON_SECRET ||= "test-cron-secret";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "postgresql://reservio:reservio@localhost:5432/reservio_test?schema=public";
