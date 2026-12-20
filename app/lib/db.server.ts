/**
 * Koneksi Prisma + utilitas transaksi dengan retry otomatis dan health check.
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { env } from "~/lib/env.server";

declare global {
  // eslint-disable-next-line no-var
  var __reservioPrisma: PrismaClient | undefined;
}

function createClient() {
  return new PrismaClient({
    log: env.isDev ? ["warn", "error"] : ["error"],
    errorFormat: "minimal",
  });
}

export const db: PrismaClient =
  globalThis.__reservioPrisma ?? createClient();

if (!env.isProd) globalThis.__reservioPrisma = db;

/** Klien Prisma biasa atau klien di dalam transaksi. */
export type Db = PrismaClient | Prisma.TransactionClient;

/** Menjalankan operasi di dalam transaksi interaktif dengan timeout aman. */
export function transaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  opts?: { timeout?: number },
): Promise<T> {
  return db.$transaction(fn, { maxWait: 5_000, timeout: opts?.timeout ?? 15_000 });
}

export { Prisma };

export function isUniqueViolation(e: unknown, field?: string): boolean {
  if (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    e.code === "P2002"
  ) {
    if (!field) return true;
    const target = (e.meta?.target ?? []) as string[] | string;
    return Array.isArray(target)
      ? target.includes(field)
      : String(target).includes(field);
  }
  return false;
}

/**
 * Eksekusi query dengan retry otomatis saat koneksi terputus sebentar.
 * Cocok untuk query non-transaksi yang bisa diulangi.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { retries?: number; delayMs?: number } = {},
): Promise<T> {
  const { retries = 2, delayMs = 150 } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const isRetryable =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        ["P1001", "P1002", "P1008", "P1017"].includes(err.code);
      if (!isRetryable || attempt === retries) break;
      await new Promise((r) => setTimeout(r, delayMs * (attempt + 1)));
    }
  }
  throw lastErr;
}

/** Health check ringan untuk endpoint /api/resources/health. */
export async function dbHealthCheck(): Promise<{ ok: boolean; latencyMs: number }> {
  const start = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - start };
  } catch {
    return { ok: false, latencyMs: Date.now() - start };
  }
}
