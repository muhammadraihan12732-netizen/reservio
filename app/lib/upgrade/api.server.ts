/**
 * Infrastruktur API route v5: error handling konsisten, request guard,
 * rate limit, structured log, header keamanan, dan pengurasan event queue.
 */
import { randomUUID } from "node:crypto";
import { clientIp, rateLimit } from "~/lib/rate-limit.server";
import { inspectPayload, redactSecrets, sanitizeText } from "~/lib/upgrade/sanitize";
import { hardenApiHeaders } from "~/lib/upgrade/security-headers";
import { logStructured } from "~/lib/upgrade/logger.server";
import { insightsEvents } from "~/lib/upgrade/event-queue";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, string>;
  headers?: Record<string, string>;

  constructor(status: number, code: string, message: string, options: { details?: Record<string, string>; headers?: Record<string, string> } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.headers = options.headers;
  }
}

export type ApiSuccess<T> = { ok: true; data: T; requestId: string; meta?: Record<string, unknown> };
export type ApiFailure = { ok: false; error: { code: string; message: string; details?: Record<string, string> }; requestId: string };

export function apiJson<T>(data: T, init: { status?: number; requestId?: string; headers?: Record<string, string> } = {}): Response {
  const requestId = init.requestId ?? "untracked";
  const payload: ApiSuccess<T> = { ok: true, data, requestId };
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: hardenApiHeaders({ "Content-Type": "application/json; charset=utf-8" }, requestId, init.headers),
  });
}

export function apiFailure(status: number, code: string, message: string, init: { requestId?: string; details?: Record<string, string>; headers?: Record<string, string> } = {}): Response {
  const requestId = init.requestId ?? "untracked";
  const payload: ApiFailure = { ok: false, error: { code, message, ...(init.details ? { details: init.details } : {}) }, requestId };
  return new Response(JSON.stringify(payload), {
    status,
    headers: hardenApiHeaders({ "Content-Type": "application/json; charset=utf-8" }, requestId, init.headers),
  });
}

/** Membaca body JSON dengan batas ukuran, validasi struktur, dan tanpa kunci berbahaya. */
export async function readJsonBody(request: Request, maxBytes = 16_384): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(contentType)) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type harus application/json.");
  }
  const lenHeader = request.headers.get("content-length");
  if (lenHeader && Number(lenHeader) > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", `Body melebihi batas ${maxBytes} byte.`);
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", `Body melebihi batas ${maxBytes} byte.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Body bukan JSON yang valid.");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiError(400, "INVALID_BODY", "Body harus berupa objek JSON.");
  }
  const inspection = inspectPayload(parsed, { maxDepth: 4, maxKeys: 30, maxStringLength: 500, maxArrayItems: 50 });
  if (!inspection.ok) throw new ApiError(400, inspection.code, inspection.reason);
  return parsed;
}

/** Validasi query string: jumlah parameter, panjang nilai, dan kunci berbahaya. */
export function inspectSearchParams(url: URL): void {
  if (url.search.length > 2048) throw new ApiError(414, "QUERY_TOO_LONG", "Query string terlalu panjang.");
  const obj: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of url.searchParams) {
    count++;
    if (count > 40) throw new ApiError(400, "TOO_MANY_PARAMS", "Terlalu banyak parameter query.");
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k)) throw new ApiError(400, "UNSAFE_PARAM", "Nama parameter tidak valid.");
    if (v.length > 1000) throw new ApiError(400, "PARAM_TOO_LONG", `Nilai parameter '${k}' terlalu panjang.`);
    obj[k] = v;
  }
  const inspection = inspectPayload(obj, { maxKeys: 40, maxStringLength: 1000 });
  if (!inspection.ok) throw new ApiError(400, inspection.code, inspection.reason);
}

export type GuardOptions = {
  name: string;
  limit?: number;
  windowMs?: number;
  /** Kunci rate limit tambahan (mis. user id); default IP klien. */
  rateKey?: string;
};

export type GuardContext = {
  requestId: string;
  url: URL;
  request: Request;
};

/** Menguras event queue ringan ke structured log (tanpa PII). */
export function flushInsightEvents(): number {
  const drained = insightsEvents.drain(25);
  for (const ev of drained) {
    const safeMeta: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(ev.payload)) {
      if (typeof v === "string") safeMeta[k] = redactSecrets(v).slice(0, 120);
      else if (typeof v === "number" || typeof v === "boolean" || v === null) safeMeta[k] = v;
    }
    logStructured("info", `queue.${ev.type}`, { meta: { queueId: ev.id, ...safeMeta } });
  }
  return drained.length;
}

export function enqueueInsightEvent(type: string, payload: Record<string, unknown> = {}): void {
  insightsEvents.enqueue(type, payload);
}

/**
 * Wrapper standar untuk resource route insights:
 * request id → guard query → rate limit → handler → log terstruktur → error aman.
 */
export async function handleInsightsApi(request: Request, options: GuardOptions, handler: (ctx: GuardContext) => Promise<Response>): Promise<Response> {
  const requestId = randomUUID();
  const started = Date.now();
  const url = new URL(request.url);
  const endpoint = url.pathname;
  const method = request.method.toUpperCase();
  let status = 500;

  try {
    inspectSearchParams(url);
    if (options.limit !== undefined) {
      const key = `upgrade-insights:${options.name}:${options.rateKey ?? clientIp(request)}`;
      const result = rateLimit(key, { limit: options.limit, windowMs: options.windowMs ?? 60_000 });
      if (!result.ok) {
        throw new ApiError(429, "RATE_LIMITED", "Terlalu banyak permintaan. Coba lagi sebentar lagi.", {
          headers: { "Retry-After": String(result.retryAfterSec) },
        });
      }
    }
    const res = await handler({ requestId, url, request });
    status = res.status;
    // Pastikan header keamanan & request id ikut pada respons sukses/stream apa pun.
    const headers = hardenApiHeaders(res.headers, requestId);
    if (res.headers.has("Content-Disposition") && !headers.has("Content-Disposition")) {
      headers.set("Content-Disposition", res.headers.get("Content-Disposition")!);
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  } catch (err) {
    if (err instanceof ApiError) {
      status = err.status;
      return apiFailure(err.status, err.code, err.message, { requestId, details: err.details, headers: err.headers });
    }
    if (err instanceof Response) {
      // Mis. redirect dari guard auth: ubah menjadi error JSON yang aman.
      status = err.status >= 400 ? err.status : 500;
      const code = status === 401 ? "UNAUTHENTICATED" : status === 403 ? "FORBIDDEN" : "REQUEST_FAILED";
      const message = status === 401 ? "Sesi tidak ditemukan atau sudah berakhir." : status === 403 ? "Anda tidak memiliki akses." : "Permintaan tidak dapat diproses.";
      return apiFailure(status, code, message, { requestId });
    }
    status = 500;
    const message = err instanceof Error ? redactSecrets(err.message, [process.env.SESSION_SECRET ?? ""]) : "Kesalahan tak terduga";
    logStructured("error", "api.unhandled", { requestId, endpoint, method, status, durationMs: Date.now() - started, meta: { message: message.slice(0, 180) } });
    return apiFailure(500, "INTERNAL_ERROR", "Terjadi kesalahan pada server. Silakan coba lagi.", { requestId });
  } finally {
    const durationMs = Date.now() - started;
    const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
    logStructured(level, "api.request", { requestId, endpoint, method, status, durationMs });
    try {
      flushInsightEvents();
    } catch {
      /* logging tidak boleh mengganggu respons */
    }
  }
}

/** Sanitasi teks query untuk dipakai di service (tanpa karakter kontrol, batas panjang). */
export function cleanQuery(value: unknown, maxLength = 120): string {
  return sanitizeText(value, { maxLength, collapseWhitespace: true });
}
