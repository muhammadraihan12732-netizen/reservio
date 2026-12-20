/**
 * Menentukan IP klien dari header proxy.
 *
 * `X-Forwarded-For` berisi daftar "klien, proxy1, proxy2, …": proxy **menambahkan** ke daftar itu, jadi entri paling KIRI
 * dapat dipalsukan klien. Yang dapat dipercaya hanyalah entri yang ditambahkan proxy milik kita, yaitu
 * `trustedProxies` entri dari KANAN (1 = satu reverse proxy di depan aplikasi, mis. nginx/Caddy/load balancer).
 * `trustedProxies = 0` = tanpa proxy: header diabaikan sama sekali (semua klien berbagi satu bucket "direct").
 */
export function pickClientIp(xForwardedFor: string | null, xRealIp: string | null, trustedProxies: number): string {
  if (trustedProxies <= 0) return "direct";
  const list = (xForwardedFor ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  if (list.length > 0) return list[Math.max(0, list.length - trustedProxies)]!;
  return xRealIp?.trim() || "unknown";
}
