/**
 * Utilitas sanitasi & validasi input untuk lapisan API Reservio v5.
 * Fokus: pertahanan XSS/injeksi/Prototype Pollution tanpa mengubah data lama.
 */

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export type SanitizeOptions = {
  maxLength?: number;
  allowNewlines?: boolean;
  collapseWhitespace?: boolean;
};

/** Membersihkan teks: hapus karakter kontrol, batasi panjang, rapikan spasi. */
export function sanitizeText(input: unknown, options: SanitizeOptions = {}): string {
  const { maxLength = 2000, allowNewlines = false, collapseWhitespace = false } = options;
  if (typeof input !== "string") return "";
  let s = input.normalize("NFKC");
  if (!allowNewlines) s = s.replace(/[\r\n\t]+/g, " ");
  else s = s.replace(/\r\n?/g, "\n").replace(/[\t]+/g, "  ");
  s = s.replace(CONTROL_CHARS, "");
  if (collapseWhitespace) s = s.replace(/[ ]{2,}/g, " ");
  s = s.trim();
  if (s.length > maxLength) s = s.slice(0, maxLength).trimEnd();
  return s;
}

/** Escape karakter HTML (untuk konteks non-React, mis. email/PDF/log). */
export function escapeHtml(input: unknown): string {
  const s = typeof input === "string" ? input : String(input ?? "");
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escape untuk konten XML/SVG. */
export function escapeXml(input: unknown): string {
  const s = typeof input === "string" ? input : String(input ?? "");
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Deteksi pola berbahaya yang umum dipakai pada serangan injeksi. */
export function containsDangerousPattern(input: string): boolean {
  const s = input.toLowerCase();
  return (
    /<\s*\/?\s*(script|iframe|object|embed|svg|math|link|meta|style)\b/i.test(input) ||
    /javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i.test(s) ||
    /\bon\w+\s*=/i.test(input) ||
    /\.\.\//.test(input) ||
    /\$\s*(where|ne|gt|lt|regex|expr|function)\b/i.test(input) ||
    /union\s+(all\s+)?select\b/i.test(s) ||
    /drop\s+table\b/i.test(s) ||
    /--\s/.test(s) && /\bor\b\s+1\s*=\s*1/i.test(s)
  );
}

/** Sanitasi parameter pencarian: teks polos, tanpa karakter kontrol, batas panjang. */
export function sanitizeQuery(input: unknown, maxLength = 120): string {
  return sanitizeText(input, { maxLength, collapseWhitespace: true });
}

export type PayloadInspection = { ok: true } | { ok: false; reason: string; code: "TOO_DEEP" | "TOO_MANY_KEYS" | "TOO_LARGE" | "UNSAFE_KEY" | "TOO_MANY_ITEMS" };

export type PayloadLimits = {
  maxDepth?: number;
  maxKeys?: number;
  maxStringLength?: number;
  maxArrayItems?: number;
};

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Memeriksa objek JSON (hasil parse body/query) terhadap batas ukuran,
 * kedalaman, jumlah kunci, serta kunci berbahaya (prototype pollution / operator injection).
 */
export function inspectPayload(value: unknown, limits: PayloadLimits = {}): PayloadInspection {
  const { maxDepth = 6, maxKeys = 80, maxStringLength = 4000, maxArrayItems = 200 } = limits;
  let keys = 0;

  function walk(v: unknown, depth: number): PayloadInspection {
    if (depth > maxDepth) return { ok: false, code: "TOO_DEEP", reason: `Struktur data melebihi kedalaman maksimum (${maxDepth}).` };
    if (v === null || v === undefined) return { ok: true };
    if (typeof v === "string") {
      if (v.length > maxStringLength) return { ok: false, code: "TOO_LARGE", reason: `Teks melebihi batas ${maxStringLength} karakter.` };
      return { ok: true };
    }
    if (typeof v === "number" || typeof v === "boolean") return { ok: true };
    if (typeof v !== "object") return { ok: false, code: "UNSAFE_KEY", reason: "Tipe data tidak didukung." };
    if (Array.isArray(v)) {
      if (v.length > maxArrayItems) return { ok: false, code: "TOO_MANY_ITEMS", reason: `Array melebihi batas ${maxArrayItems} item.` };
      for (const item of v) {
        const r = walk(item, depth + 1);
        if (!r.ok) return r;
      }
      return { ok: true };
    }
    for (const [k, item] of Object.entries(v as Record<string, unknown>)) {
      keys++;
      if (keys > maxKeys) return { ok: false, code: "TOO_MANY_KEYS", reason: `Jumlah kunci melebihi batas ${maxKeys}.` };
      if (UNSAFE_KEYS.has(k) || k.startsWith("$") || k.includes("\u0000")) {
        return { ok: false, code: "UNSAFE_KEY", reason: "Kunci data tidak diizinkan." };
      }
      const r = walk(item, depth + 1);
      if (!r.ok) return r;
    }
    return { ok: true };
  }

  return walk(value, 0);
}

/** Validasi URL yang aman dipakai sebagai tautan/gambar (relatif atau http/https). */
export function isSafeUrl(url: unknown): boolean {
  if (typeof url !== "string") return false;
  const s = url.trim();
  if (!s || s.length > 2000) return false;
  if (/^\/(?!\/)/.test(s)) return !containsDangerousPattern(s);
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Membersihkan nama file agar aman dipakai di header Content-Disposition. */
export function sanitizeFilename(input: string, fallback = "reservio-export"): string {
  const cleaned = input
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}

/** Mengganti kemunculan token rahasia di log/teks error. */
export function redactSecrets(text: string, secrets: string[] = []): string {
  let out = text;
  for (const s of secrets) {
    if (s && s.length >= 6) out = out.split(s).join("***");
  }
  return out.replace(/(bearer\s+)[A-Za-z0-9._-]+/gi, "$1***").replace(/(password|token|secret)\s*[:=]\s*\S+/gi, "$1=***");
}
