import { z } from "zod";

const boolString = z
  .enum(["true", "false", ""])
  .default("false")
  .transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET minimal 32 karakter"),
  CRON_SECRET: z.string().default(""),
  // Jumlah reverse proxy tepercaya di depan aplikasi (untuk membaca IP klien dari X-Forwarded-For). 0 = tanpa proxy.
  TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).max(10).default(1),

  PAYMENT_PROVIDER: z.enum(["midtrans", "mock"]).default("mock"),
  MIDTRANS_SERVER_KEY: z.string().default(""),
  MIDTRANS_CLIENT_KEY: z.string().default(""),
  MIDTRANS_IS_PRODUCTION: boolString,

  RESEND_API_KEY: z.string().default(""),
  EMAIL_FROM: z.string().default("Reservio <no-reply@example.com>"),

  WHATSAPP_ENABLED: boolString,
  WHATSAPP_TOKEN: z.string().default(""),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(""),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  LOCAL_UPLOAD_DIR: z.string().default("./public/uploads"),
  S3_ENDPOINT: z.string().default(""),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().default(""),
  S3_ACCESS_KEY_ID: z.string().default(""),
  S3_SECRET_ACCESS_KEY: z.string().default(""),
  S3_PUBLIC_URL: z.string().default(""),

  BACKUP_DIR: z.string().default("./backups"),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Konfigurasi environment tidak valid → ${msg}`);
  }
  const e = parsed.data;
  if (e.NODE_ENV === "production") {
    if (e.PAYMENT_PROVIDER === "mock") {
      throw new Error("PAYMENT_PROVIDER=mock tidak diizinkan di production.");
    }
    if (e.PAYMENT_PROVIDER === "midtrans" && !e.MIDTRANS_SERVER_KEY) {
      throw new Error("MIDTRANS_SERVER_KEY wajib diisi di production.");
    }
    if (e.SESSION_SECRET.startsWith("dev-only")) {
      throw new Error("SESSION_SECRET masih memakai nilai contoh. Ganti dengan nilai acak.");
    }
  }
  return {
    ...e,
    isProd: e.NODE_ENV === "production",
    isDev: e.NODE_ENV === "development",
  };
}

export const env = load();
