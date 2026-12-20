/**
 * Header keamanan tambahan untuk lapisan v5.
 * Fungsi murni agar dapat dipakai di entry.server (dokumen) maupun resource route API.
 */

export const UPGRADE_VERSION = "5.0.0";

/** Header aditif yang melengkapi header keamanan lama di entry.server.tsx. */
export function applyUpgradeSecurityHeaders(headers: Headers): void {
  if (!headers.has("X-Content-Type-Options")) headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("X-Frame-Options")) headers.set("X-Frame-Options", "DENY");
  if (!headers.has("Referrer-Policy")) headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-DNS-Prefetch-Control", "off");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Origin-Agent-Cluster", "?1");
  if (!headers.has("Permissions-Policy")) {
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  }
}

/** Menambahkan header keamanan + request id + no-store pada respons API. */
export function hardenApiHeaders(headers: HeadersInit | undefined, requestId: string, extra?: Record<string, string>): Headers {
  const h = new Headers(headers);
  applyUpgradeSecurityHeaders(h);
  h.set("Cache-Control", "no-store, max-age=0");
  h.set("X-Request-Id", requestId);
  h.set("X-Reservio-Upgrade", UPGRADE_VERSION);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) h.set(k, v);
  }
  return h;
}
