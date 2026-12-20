/**
 * Rate limiter sliding-window (in-memory, per proses).
 * Mendukung beberapa strategi: per-IP, per-user, per-endpoint.
 * Untuk deployment multi-instance, ganti store dengan Redis (antarmuka sama).
 */
import { env } from "~/lib/env.server";
import { pickClientIp } from "~/lib/utils/client-ip";

type Bucket = { hits: number[] };
const buckets = new Map<string, Bucket>();

let lastSweep = Date.now();
function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) {
    if (b.hits.length === 0 || now - b.hits[b.hits.length - 1]! > 3_600_000) {
      buckets.delete(k);
    }
  }
}

export type RateLimitResult =
  | { ok: true; remaining: number; retryAfterSec: 0 }
  | { ok: false; remaining: 0; retryAfterSec: number };

export function rateLimit(
  key: string,
  opts: { limit: number; windowMs: number },
): RateLimitResult {
  const now = Date.now();
  sweep(now);
  const bucket = buckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < opts.windowMs);
  if (bucket.hits.length >= opts.limit) {
    const retryAfterSec = Math.ceil(
      (opts.windowMs - (now - bucket.hits[0]!)) / 1000,
    );
    buckets.set(key, bucket);
    return { ok: false, remaining: 0, retryAfterSec };
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { ok: true, remaining: opts.limit - bucket.hits.length, retryAfterSec: 0 };
}

/**
 * Rate limit yang menggabungkan batas per-IP dan per-user (lebih longgar untuk user terautentikasi).
 */
export function rateLimitUser(
  request: Request,
  userId: string | null,
  opts: { ipLimit: number; userLimit: number; windowMs: number; prefix: string },
): RateLimitResult {
  const ip = clientIp(request);
  if (userId) {
    return rateLimit(`${opts.prefix}:user:${userId}`, {
      limit: opts.userLimit,
      windowMs: opts.windowMs,
    });
  }
  return rateLimit(`${opts.prefix}:ip:${ip}`, {
    limit: opts.ipLimit,
    windowMs: opts.windowMs,
  });
}

export function clientIp(request: Request): string {
  return pickClientIp(
    request.headers.get("x-forwarded-for"),
    request.headers.get("x-real-ip"),
    env.TRUSTED_PROXY_COUNT,
  );
}

/** Mengembalikan jumlah entri aktif (untuk monitoring). */
export function rateLimitStats(): { buckets: number; totalHits: number } {
  let totalHits = 0;
  for (const b of buckets.values()) totalHits += b.hits.length;
  return { buckets: buckets.size, totalHits };
}

/** Reset khusus untuk test. */
export function __resetRateLimits() {
  buckets.clear();
}
