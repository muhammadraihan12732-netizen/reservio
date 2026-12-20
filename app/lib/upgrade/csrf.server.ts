/**
 * Proteksi CSRF tambahan (double-submit cookie + HMAC bertanda tangan) untuk
 * endpoint mutasi v5 (mis. ekspor insights). Melengkapi `assertSameOrigin` lama.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createCookie } from "@remix-run/node";
import { env } from "~/lib/env.server";

export const CSRF_HEADER = "x-reservio-csrf";
export const CSRF_COOKIE_NAME = "__rsv_insights_csrf";
export const CSRF_TTL_SECONDS = 3600;

const csrfCookie = createCookie(CSRF_COOKIE_NAME, {
  httpOnly: true,
  secure: env.isProd,
  sameSite: "lax",
  path: "/",
  maxAge: CSRF_TTL_SECONDS,
});

function sign(payload: string): string {
  return createHmac("sha256", env.SESSION_SECRET).update(payload).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

export type IssuedCsrf = {
  token: string;
  cookieHeader: string;
  expiresInSeconds: number;
  header: string;
  cookieName: string;
};

/** Membuat token `exp.nonce.signature` dan cookie httpOnly yang menyertainya. */
export async function issueCsrfToken(nowMs = Date.now()): Promise<IssuedCsrf> {
  const expires = Math.floor(nowMs / 1000) + CSRF_TTL_SECONDS;
  const nonce = randomBytes(16).toString("hex");
  const payload = `${expires}.${nonce}`;
  const token = `${payload}.${sign(payload)}`;
  return {
    token,
    cookieHeader: await csrfCookie.serialize(token),
    expiresInSeconds: CSRF_TTL_SECONDS,
    header: CSRF_HEADER,
    cookieName: CSRF_COOKIE_NAME,
  };
}

/** Verifikasi tanda tangan, masa berlaku, dan kesamaan dengan nonce cookie. */
export function verifyCsrfToken(token: string | null | undefined, nowMs = Date.now()): { ok: boolean; reason?: "MISSING" | "MALFORMED" | "EXPIRED" | "BAD_SIGNATURE" } {
  if (!token) return { ok: false, reason: "MISSING" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "MALFORMED" };
  const [expRaw, nonce, sig] = parts as [string, string, string];
  const expires = Number(expRaw);
  if (!Number.isFinite(expires) || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(sig)) {
    return { ok: false, reason: "MALFORMED" };
  }
  if (expires * 1000 <= nowMs) return { ok: false, reason: "EXPIRED" };
  const expected = sign(`${expRaw}.${nonce}`);
  if (!safeEqualHex(sig, expected)) return { ok: false, reason: "BAD_SIGNATURE" };
  return { ok: true };
}

export type CsrfCheck =
  | { ok: true }
  | { ok: false; status: 403; code: "CSRF_MISSING" | "CSRF_INVALID" | "CSRF_COOKIE_MISMATCH"; message: string };

/** Memeriksa header `x-reservio-csrf` dan kecocokannya dengan cookie httpOnly. */
export async function verifyCsrfRequest(request: Request, nowMs = Date.now()): Promise<CsrfCheck> {
  const headerToken = request.headers.get(CSRF_HEADER);
  if (!headerToken) {
    return { ok: false, status: 403, code: "CSRF_MISSING", message: "Token CSRF tidak ditemukan pada header." };
  }
  const v = verifyCsrfToken(headerToken, nowMs);
  if (!v.ok) {
    return { ok: false, status: 403, code: "CSRF_INVALID", message: "Token CSRF tidak valid atau kedaluwarsa." };
  }
  const cookieToken = await csrfCookie.parse(request.headers.get("Cookie"));
  if (typeof cookieToken !== "string" || cookieToken.length === 0) {
    return { ok: false, status: 403, code: "CSRF_COOKIE_MISMATCH", message: "Cookie CSRF tidak ditemukan." };
  }
  if (!safeEqualHex(cookieToken, headerToken)) {
    return { ok: false, status: 403, code: "CSRF_COOKIE_MISMATCH", message: "Token CSRF tidak cocok dengan cookie sesi." };
  }
  return { ok: true };
}

/** Hanya untuk unit test: buat token dengan masa berlaku kustom. */
export function __createExpiredToken(nowMs = Date.now()): string {
  const expires = Math.floor(nowMs / 1000) - 10;
  const nonce = "0".repeat(32);
  const payload = `${expires}.${nonce}`;
  return `${payload}.${sign(payload)}`;
}
