/**
 * Dataset demo + fungsi pencarian murni untuk Reservio Insights (v5).
 *
 * Modul ini TIDAK menyentuh database dan aman diimpor di browser maupun server.
 * Dipakai sebagai fallback eksplisit (`mode: "demo"`) ketika pengguna belum
 * login, belum punya bisnis, atau database sedang tidak dapat dijangkau —
 * sehingga halaman /insights tetap berfungsi penuh tanpa membocorkan data asli.
 */
import { buildSuggestions, fuzzyScore, matchFields } from "~/lib/upgrade/fuzzy-search";
import {
  formatDateOnly,
  paginateArray,
  parseCsvParam,
  presetRange,
  trendPercent,
  validateDateRange,
  type PaginationMeta,
} from "~/lib/upgrade/query";
import { escapeXml } from "~/lib/upgrade/sanitize";
import { datasetFromItems, datasetFromMedia, type ExportDataset, type ExportScope } from "~/lib/insights-export";
import type { InsightScope, InsightSort, InsightType, MediaKind, MediaKindConcrete, MediaSort } from "./insights.schema";

// ───────────────────────── Tipe bersama ─────────────────────────

export type InsightItem = {
  id: string;
  type: InsightType;
  title: string;
  subtitle: string;
  description: string;
  status: string;
  amount: number | null;
  date: string;
  tags: string[];
  meta: Record<string, string | number | null>;
  score?: number;
  matchedFields?: string[];
};

export type InsightSearchResponse = {
  mode: "live" | "demo";
  generatedAt: string;
  query: string;
  types: InsightType[];
  sort: InsightSort;
  range: { from: string | null; to: string | null };
  items: InsightItem[];
  pagination: PaginationMeta;
  suggestions: string[];
  tookMs: number;
  notice?: string;
};

export type MediaItem = {
  id: string;
  name: string;
  kind: MediaKindConcrete;
  mime: string;
  sizeBytes: number;
  createdAt: string;
  source: string;
  description: string;
  caption: string;
  url: string;
  tags: string[];
  width: number;
  height: number;
};

export type MediaResponse = {
  mode: "live" | "demo";
  generatedAt: string;
  items: MediaItem[];
  pagination: PaginationMeta;
  counts: Record<MediaKind, number>;
  filters: { q: string; kind: MediaKind; mime: string | null; minSize: number | null; maxSize: number | null; from: string | null; to: string | null; sort: MediaSort };
  notice?: string;
};

export type OverviewKpi = {
  key: string;
  label: string;
  value: number;
  format: "currency" | "number" | "rating";
  delta: number | null;
  trend: number[];
  hint: string;
};

export type OverviewResponse = {
  mode: "live" | "demo";
  generatedAt: string;
  range: { days: number; from: string; to: string };
  business: { name: string; city: string | null; plan: string | null } | null;
  kpis: OverviewKpi[];
  revenueSeries: Array<{ date: string; value: number }>;
  statusBreakdown: Array<{ label: string; value: number }>;
  topServices: Array<{ name: string; bookings: number; revenue: number }>;
  channels: Array<{ label: string; value: number }>;
  activity: Array<{ id: string; type: InsightType; title: string; detail: string; at: string }>;
  alerts: Array<{ level: "info" | "warn" | "success"; title: string; message: string }>;
  notice?: string;
};

export type InsightsDatasetStats = { items: number; media: number; bookings: number; services: number; customers: number; reviews: number; staff: number };

// ───────────────────────── Utilitas deterministik ─────────────────────────

/** PRNG deterministik (mulberry32) agar angka demo sama di server & klien. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoAt(now: Date, daysAgo: number, hour = 10, minute = 0): string {
  const d = new Date(now.getTime() - daysAgo * 86_400_000);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateKey(iso: string): string {
  return iso.slice(0, 10);
}

// ───────────────────────── Data demo: item insights ─────────────────────────

type BookingSeed = { ref: string; service: string; customer: string; staff: string; status: string; payment: string; amount: number; daysAgo: number; hour: number; minutes: number };

const BOOKING_SEEDS: BookingSeed[] = [
  { ref: "AUR-2612-014", service: "Hair Coloring", customer: "Nadia Puspita", staff: "Rangga Wijaya", status: "COMPLETED", payment: "PAID", amount: 299_000, daysAgo: 0, hour: 10, minutes: 75 },
  { ref: "AUR-2612-013", service: "Facial Brightening", customer: "Citra Lestari", staff: "Salsa Maharani", status: "CONFIRMED", payment: "PAID", amount: 175_000, daysAgo: 0, hour: 13, minutes: 60 },
  { ref: "AUR-2612-012", service: "Hair Spa (Ruang Privat)", customer: "Dewi Anggraini", staff: "Nadia Safitri", status: "CHECKED_IN", payment: "DEPOSIT", amount: 220_000, daysAgo: 1, hour: 9, minutes: 90 },
  { ref: "AUR-2612-011", service: "Potong Rambut & Styling", customer: "Bagus Pratama", staff: "Nadia Safitri", status: "COMPLETED", payment: "PAID", amount: 85_000, daysAgo: 1, hour: 14, minutes: 45 },
  { ref: "AUR-2612-010", service: "Manicure & Pedicure", customer: "Salsabila Putri", staff: "Salsa Maharani", status: "COMPLETED", payment: "PAID", amount: 140_000, daysAgo: 2, hour: 11, minutes: 75 },
  { ref: "AUR-2612-009", service: "Creambath & Pijat Kepala", customer: "Rizky Ramadhan", staff: "Nadia Safitri", status: "CANCELLED", payment: "REFUNDED", amount: 120_000, daysAgo: 3, hour: 16, minutes: 60 },
  { ref: "AUR-2612-008", service: "Hair Coloring + Hair Spa", customer: "Amanda Kartika", staff: "Rangga Wijaya", status: "COMPLETED", payment: "PAID", amount: 519_000, daysAgo: 4, hour: 10, minutes: 150 },
  { ref: "AUR-2612-007", service: "Paket Pengantin Aurora", customer: "Kirana Maharani", staff: "Salsa Maharani", status: "PENDING", payment: "UNPAID", amount: 1_250_000, daysAgo: 5, hour: 8, minutes: 180 },
  { ref: "AUR-2612-006", service: "Facial Brightening", customer: "Intan Permatasari", staff: "Salsa Maharani", status: "COMPLETED", payment: "PAID", amount: 175_000, daysAgo: 6, hour: 15, minutes: 60 },
  { ref: "AUR-2612-005", service: "Potong Rambut & Styling", customer: "Fajar Nugroho", staff: "Dimas Prakoso", status: "NO_SHOW", payment: "UNPAID", amount: 85_000, daysAgo: 8, hour: 17, minutes: 45 },
  { ref: "AUR-2612-004", service: "Hair Smoothing", customer: "Melati Kusuma", staff: "Rangga Wijaya", status: "COMPLETED", payment: "PAID", amount: 650_000, daysAgo: 10, hour: 9, minutes: 120 },
  { ref: "AUR-2612-003", service: "Manicure & Pedicure", customer: "Putri Ayu", staff: "Salsa Maharani", status: "COMPLETED", payment: "PAID", amount: 140_000, daysAgo: 13, hour: 13, minutes: 75 },
  { ref: "AUR-2612-002", service: "Hair Coloring", customer: "Tania Wijaya", staff: "Rangga Wijaya", status: "COMPLETED", payment: "PAID", amount: 299_000, daysAgo: 17, hour: 11, minutes: 75 },
  { ref: "AUR-2612-001", service: "Creambath & Pijat Kepala", customer: "Hendra Saputra", staff: "Nadia Safitri", status: "COMPLETED", payment: "PAID", amount: 120_000, daysAgo: 21, hour: 15, minutes: 60 },
];

function bookingItems(now: Date): InsightItem[] {
  return BOOKING_SEEDS.map((b, i) => ({
    id: `demo-booking-${i + 1}`,
    type: "bookings",
    title: `Booking ${b.service}`,
    subtitle: `${b.ref} · ${b.customer}`,
    description: `Dijadwalkan bersama ${b.staff} selama ${b.minutes} menit. Status pembayaran ${b.payment.toLowerCase()}${b.status === "CANCELLED" ? " · dana dikembalikan sesuai kebijakan." : "."}`,
    status: b.status,
    amount: b.amount,
    date: isoAt(now, b.daysAgo, b.hour, 0),
    tags: [b.service, b.staff, b.ref],
    meta: {
      referensi: b.ref,
      layanan: b.service,
      pelanggan: b.customer,
      staf: b.staff,
      pembayaran: b.payment,
      durasiMenit: b.minutes,
    },
  }));
}

const SERVICE_SEEDS: Array<{ name: string; category: string; price: number; duration: number; active: boolean; daysAgo: number; desc: string }> = [
  { name: "Potong Rambut & Styling", category: "Rambut", price: 85_000, duration: 45, active: true, daysAgo: 46, desc: "Konsultasi gaya, potong, dan blow styling dengan produk perawatan ringan." },
  { name: "Hair Coloring", category: "Rambut", price: 299_000, duration: 75, active: true, daysAgo: 44, desc: "Pewarnaan rambut penuh dengan produk bebas amonia, termasuk konsultasi warna." },
  { name: "Creambath & Pijat Kepala", category: "Rambut", price: 120_000, duration: 60, active: true, daysAgo: 41, desc: "Perawatan kulit kepala dan rambut dengan pijat relaksasi 15 menit." },
  { name: "Facial Brightening", category: "Perawatan Wajah", price: 175_000, duration: 60, active: true, daysAgo: 38, desc: "Pembersihan mendalam, eksfoliasi lembut, dan masker pencerah." },
  { name: "Manicure & Pedicure", category: "Kuku", price: 140_000, duration: 75, active: true, daysAgo: 33, desc: "Perawatan kuku tangan dan kaki, termasuk kutikula dan hand massage." },
  { name: "Hair Spa (Ruang Privat)", category: "Rambut", price: 220_000, duration: 90, active: true, daysAgo: 29, desc: "Hair spa premium di ruang privat dengan aromaterapi." },
  { name: "Hair Smoothing", category: "Rambut", price: 650_000, duration: 120, active: true, daysAgo: 22, desc: "Smoothing keratin untuk rambut lebih halus hingga 3 bulan." },
  { name: "Paket Pengantin Aurora", category: "Paket", price: 1_250_000, duration: 180, active: false, daysAgo: 61, desc: "Paket lengkap rias rambut, makeup, dan perawatan wajah untuk hari istimewa." },
];

function serviceItems(now: Date): InsightItem[] {
  return SERVICE_SEEDS.map((s, i) => ({
    id: `demo-service-${i + 1}`,
    type: "services",
    title: s.name,
    subtitle: `${s.category} · ${s.duration} menit`,
    description: s.desc,
    status: s.active ? "AKTIF" : "NONAKTIF",
    amount: s.price,
    date: isoAt(now, s.daysAgo, 9),
    tags: [s.category, s.active ? "aktif" : "arsip"],
    meta: { kategori: s.category, durasiMenit: s.duration, harga: s.price },
  }));
}

const CUSTOMER_SEEDS: Array<{ name: string; email: string; status: string; spent: number; bookings: number; points: number; daysAgo: number; tags: string[] }> = [
  { name: "Amanda Kartika", email: "amanda.k@contoh.id", status: "VIP", spent: 4_870_000, bookings: 14, points: 1_240, daysAgo: 4, tags: ["vip", "hair-color", "loyal"] },
  { name: "Kirana Maharani", email: "kirana.m@contoh.id", status: "VIP", spent: 3_950_000, bookings: 8, points: 980, daysAgo: 5, tags: ["vip", "bridal"] },
  { name: "Melati Kusuma", email: "melati.k@contoh.id", status: "LOYAL", spent: 2_460_000, bookings: 11, points: 720, daysAgo: 10, tags: ["smoothing", "loyal"] },
  { name: "Nadia Puspita", email: "nadia.p@contoh.id", status: "REGULER", spent: 1_420_000, bookings: 6, points: 310, daysAgo: 0, tags: ["hair-color"] },
  { name: "Citra Lestari", email: "citra.l@contoh.id", status: "REGULER", spent: 985_000, bookings: 5, points: 214, daysAgo: 0, tags: ["facial"] },
  { name: "Bagus Pratama", email: "bagus.p@contoh.id", status: "BARU", spent: 85_000, bookings: 1, points: 25, daysAgo: 1, tags: ["walk-in"] },
  { name: "Salsabila Putri", email: "salsa.p@contoh.id", status: "REGULER", spent: 540_000, bookings: 4, points: 130, daysAgo: 2, tags: ["nail-art"] },
];

function customerItems(now: Date): InsightItem[] {
  return CUSTOMER_SEEDS.map((c, i) => ({
    id: `demo-customer-${i + 1}`,
    type: "customers",
    title: c.name,
    subtitle: `${c.email} · ${c.bookings} booking`,
    description: `Total belanja Rp${c.spent.toLocaleString("id-ID")} · ${c.points} poin loyalitas. Terakhir berkunjung ${c.daysAgo === 0 ? "hari ini" : `${c.daysAgo} hari lalu`}.`,
    status: c.status,
    amount: c.spent,
    date: isoAt(now, c.daysAgo, 11),
    tags: c.tags,
    meta: { email: c.email, booking: c.bookings, poin: c.points, segmen: c.status },
  }));
}

const REVIEW_SEEDS: Array<{ customer: string; service: string; rating: number; status: string; comment: string; daysAgo: number }> = [
  { customer: "Amanda Kartika", service: "Hair Coloring + Hair Spa", rating: 5, status: "RESPONDED", comment: "Hasil pewarnaan sangat natural dan timnya ramah. Konsultasi warnanya detail banget!", daysAgo: 3 },
  { customer: "Melati Kusuma", service: "Hair Smoothing", rating: 5, status: "PUBLISHED", comment: "Rambut jadi halus dan gampang diatur. Prosesnya sesuai estimasi waktu.", daysAgo: 9 },
  { customer: "Putri Ayu", service: "Manicure & Pedicure", rating: 4, status: "PUBLISHED", comment: "Tempat bersih dan nyaman, antrean sedikit lebih lama dari jadwal.", daysAgo: 12 },
  { customer: "Rizky Ramadhan", service: "Creambath & Pijat Kepala", rating: 2, status: "REPORTED", comment: "Jadwal sempat bergeser karena staf terlambat, semoga ke depan lebih tertib.", daysAgo: 15 },
  { customer: "Intan Permatasari", service: "Facial Brightening", rating: 5, status: "RESPONDED", comment: "Kulit terasa lebih cerah dan lembap setelah facial. Pasti kembali lagi.", daysAgo: 18 },
];

function reviewItems(now: Date): InsightItem[] {
  return REVIEW_SEEDS.map((r, i) => ({
    id: `demo-review-${i + 1}`,
    type: "reviews",
    title: `${r.rating} bintang — ${r.service}`,
    subtitle: `${r.customer} · ulasan pelanggan`,
    description: r.comment,
    status: r.status,
    amount: null,
    date: isoAt(now, r.daysAgo, 18),
    tags: ["ulasan", r.status.toLowerCase(), `${r.rating}-bintang`],
    meta: { pelanggan: r.customer, layanan: r.service, rating: r.rating, moderasi: r.status },
  }));
}

const STAFF_SEEDS: Array<{ name: string; title: string; email: string; status: string; rating: number; bookings: number; bio: string; color: string }> = [
  { name: "Nadia Safitri", title: "Hair Stylist", email: "nadia@aurora.contoh.id", status: "AKTIF", rating: 4.9, bookings: 96, bio: "Spesialis potongan layer dan creambath relaksasi dengan pengalaman 7 tahun.", color: "#a855f7" },
  { name: "Rangga Wijaya", title: "Colorist", email: "rangga@aurora.contoh.id", status: "AKTIF", rating: 4.8, bookings: 74, bio: "Ahli pewarnaan balayage, ombre, dan koreksi warna.", color: "#6366f1" },
  { name: "Salsa Maharani", title: "Beauty Therapist", email: "salsa@aurora.contoh.id", status: "AKTIF", rating: 4.9, bookings: 88, bio: "Beauty therapist bersertifikat untuk facial dan perawatan pengantin.", color: "#ec4899" },
  { name: "Dimas Prakoso", title: "Barber", email: "dimas@aurora.contoh.id", status: "CUTI", bookings: 32, rating: 4.7, bio: "Spesialis potongan pria klasik dan modern; sedang cuti hingga pekan depan.", color: "#0ea5e9" },
];

function staffItems(now: Date): InsightItem[] {
  return STAFF_SEEDS.map((s, i) => ({
    id: `demo-staff-${i + 1}`,
    type: "staff",
    title: s.name,
    subtitle: `${s.title} · ${s.email}`,
    description: `${s.bio} Rating ${s.rating} dari ${s.bookings} booking.`,
    status: s.status,
    amount: null,
    date: isoAt(now, 30 + i * 9, 8),
    tags: [s.title, s.status.toLowerCase()],
    meta: { jabatan: s.title, rating: s.rating, booking: s.bookings, warna: s.color },
  }));
}

/** Semua item demo (36 item) dengan tanggal relatif terhadap `now`. */
export function makeDemoInsights(now: Date = new Date()): InsightItem[] {
  return [...bookingItems(now), ...serviceItems(now), ...customerItems(now), ...reviewItems(now), ...staffItems(now)];
}

export function getDemoStats(now: Date = new Date()): InsightsDatasetStats {
  const items = makeDemoInsights(now);
  return {
    items: items.length,
    media: DEMO_MEDIA_COUNT,
    bookings: items.filter((i) => i.type === "bookings").length,
    services: items.filter((i) => i.type === "services").length,
    customers: items.filter((i) => i.type === "customers").length,
    reviews: items.filter((i) => i.type === "reviews").length,
    staff: items.filter((i) => i.type === "staff").length,
  };
}

// ───────────────────────── Pencarian demo ─────────────────────────

export type SearchParamsInput = {
  q?: string | null;
  types?: string | null;
  status?: string | null;
  from?: string | null;
  to?: string | null;
  sort?: InsightSort;
  page?: number;
  pageSize?: number;
};

const ALL_TYPES: InsightType[] = ["bookings", "services", "customers", "reviews", "staff"];

export function searchDemoInsights(params: SearchParamsInput, now: Date = new Date()): InsightSearchResponse {
  const started = Date.now();
  const q = (params.q ?? "").trim().slice(0, 120);
  const requestedTypes = parseCsvParam(params.types, ALL_TYPES);
  const types = requestedTypes.length > 0 ? requestedTypes : ALL_TYPES;
  const statusFilter = (params.status ?? "").trim().toLowerCase();
  const sort: InsightSort = params.sort ?? "relevance";
  const range = validateDateRange(params.from, params.to);

  let items = makeDemoInsights(now).filter((it) => types.includes(it.type));
  if (statusFilter) items = items.filter((it) => it.status.toLowerCase() === statusFilter);
  if (range.ok) {
    if (range.fromDate) items = items.filter((it) => dateKey(it.date) >= range.fromDate!);
    if (range.toDate) items = items.filter((it) => dateKey(it.date) <= range.toDate!);
  }

  if (q) {
    const scored: InsightItem[] = [];
    for (const it of items) {
      const match = matchFields(q, [
        { field: "title", text: it.title, weight: 1.2 },
        { field: "subtitle", text: it.subtitle, weight: 1.0 },
        { field: "description", text: it.description, weight: 0.65 },
        { field: "status", text: it.status, weight: 0.55 },
        { field: "tags", text: it.tags.join(" "), weight: 0.85 },
        { field: "type", text: it.type, weight: 0.45 },
      ]);
      if (!match.matched || match.score <= 0) continue;
      scored.push({ ...it, score: match.score, matchedFields: match.matchedFields });
    }
    items = scored;
  }

  const byDateDesc = (a: InsightItem, b: InsightItem) => b.date.localeCompare(a.date);
  switch (sort) {
    case "oldest":
      items.sort((a, b) => a.date.localeCompare(b.date));
      break;
    case "amount_desc":
      items.sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || byDateDesc(a, b));
      break;
    case "amount_asc":
      items.sort((a, b) => (a.amount ?? Number.MAX_SAFE_INTEGER) - (b.amount ?? Number.MAX_SAFE_INTEGER) || byDateDesc(a, b));
      break;
    case "recent":
      items.sort(byDateDesc);
      break;
    case "relevance":
    default:
      if (q) items.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || byDateDesc(a, b));
      else items.sort(byDateDesc);
      break;
  }

  const page = Math.max(1, Math.trunc(params.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.trunc(params.pageSize ?? 8)));
  const paged = paginateArray(items, page, pageSize);

  const suggestionPool = Array.from(
    new Set(makeDemoInsights(now).flatMap((it) => [it.title, ...it.tags.slice(0, 2)])),
  );
  const suggestions = buildSuggestions(q, suggestionPool, 6);

  return {
    mode: "demo",
    generatedAt: new Date().toISOString(),
    query: q,
    types,
    sort,
    range: range.ok ? { from: range.fromDate, to: range.toDate } : { from: null, to: null },
    items: paged.items,
    pagination: paged.meta,
    suggestions,
    tookMs: Math.max(0, Date.now() - started),
  };
}

/** Pencarian untuk dataset item apa pun (dipakai juga untuk data live). */
export function applySearchToItems(
  source: InsightItem[],
  params: SearchParamsInput,
  options: { mode: "live" | "demo"; notice?: string; suggestionPool?: string[] },
): InsightSearchResponse {
  const started = Date.now();
  const q = (params.q ?? "").trim().slice(0, 120);
  const requestedTypes = parseCsvParam(params.types, ALL_TYPES);
  const types = requestedTypes.length > 0 ? requestedTypes : ALL_TYPES;
  const statusFilter = (params.status ?? "").trim().toLowerCase();
  const sort: InsightSort = params.sort ?? "relevance";
  const range = validateDateRange(params.from, params.to);

  let items = source.filter((it) => types.includes(it.type));
  if (statusFilter) items = items.filter((it) => it.status.toLowerCase() === statusFilter);
  if (range.ok) {
    if (range.fromDate) items = items.filter((it) => dateKey(it.date) >= range.fromDate!);
    if (range.toDate) items = items.filter((it) => dateKey(it.date) <= range.toDate!);
  }
  if (q) {
    const scored: InsightItem[] = [];
    for (const it of items) {
      const match = matchFields(q, [
        { field: "title", text: it.title, weight: 1.2 },
        { field: "subtitle", text: it.subtitle, weight: 1.0 },
        { field: "description", text: it.description, weight: 0.65 },
        { field: "status", text: it.status, weight: 0.55 },
        { field: "tags", text: it.tags.join(" "), weight: 0.85 },
      ]);
      if (!match.matched || match.score <= 0) continue;
      scored.push({ ...it, score: match.score, matchedFields: match.matchedFields });
    }
    items = scored;
  }
  const byDateDesc = (a: InsightItem, b: InsightItem) => b.date.localeCompare(a.date);
  switch (sort) {
    case "oldest":
      items.sort((a, b) => a.date.localeCompare(b.date));
      break;
    case "amount_desc":
      items.sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || byDateDesc(a, b));
      break;
    case "amount_asc":
      items.sort((a, b) => (a.amount ?? Number.MAX_SAFE_INTEGER) - (b.amount ?? Number.MAX_SAFE_INTEGER) || byDateDesc(a, b));
      break;
    case "recent":
      items.sort(byDateDesc);
      break;
    default:
      if (q) items.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || byDateDesc(a, b));
      else items.sort(byDateDesc);
  }
  const page = Math.max(1, Math.trunc(params.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.trunc(params.pageSize ?? 8)));
  const paged = paginateArray(items, page, pageSize);
  const pool = options.suggestionPool ?? Array.from(new Set(source.flatMap((it) => [it.title, ...it.tags.slice(0, 2)])));
  return {
    mode: options.mode,
    generatedAt: new Date().toISOString(),
    query: q,
    types,
    sort,
    range: range.ok ? { from: range.fromDate, to: range.toDate } : { from: null, to: null },
    items: paged.items,
    pagination: paged.meta,
    suggestions: buildSuggestions(q, pool, 6),
    tookMs: Math.max(0, Date.now() - started),
    ...(options.notice ? { notice: options.notice } : {}),
  };
}

// ───────────────────────── Ringkasan demo ─────────────────────────

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function dayLabel(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  const mi = Math.max(0, Math.min(11, Number(m) - 1));
  return `${Number(d)} ${MONTHS_SHORT[mi] ?? ""}`;
}

export function buildDemoOverview(days: number, now: Date = new Date()): OverviewResponse {
  const safeDays = Math.min(90, Math.max(1, Math.trunc(days || 30)));
  const { from, to } = presetRange(safeDays, now);
  const rand = seeded(20261219 + safeDays);
  const revenueSeries: Array<{ date: string; value: number }> = [];
  const start = new Date(`${from}T00:00:00.000Z`);
  let totalRevenue = 0;
  for (let i = 0; i < safeDays; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const dow = d.getUTCDay();
    const base = dow === 0 ? 620_000 : dow === 6 ? 2_450_000 : dow === 5 ? 1_950_000 : 1_420_000;
    const wave = Math.sin((i / Math.max(7, safeDays)) * Math.PI * 2) * 180_000;
    const noise = (rand() - 0.5) * 420_000;
    const value = Math.max(250_000, Math.round((base + wave + noise) / 5_000) * 5_000);
    totalRevenue += value;
    revenueSeries.push({ date: formatDateOnly(d), value });
  }

  const elapsed = Math.max(14, safeDays);
  const prevRevenue = Math.round(totalRevenue / (1 + (0.082 + rand() * 0.05)));
  const bookingsDone = Math.round((totalRevenue / 168_000) * 0.82);
  const prevBookings = Math.round(bookingsDone / 1.064);
  const newCustomers = Math.max(4, Math.round(safeDays * 1.7 + rand() * 9));
  const prevNewCustomers = Math.max(4, Math.round(newCustomers / 0.958));
  const rating = Math.round((4.74 + rand() * 0.1) * 100) / 100;
  const prevRating = Math.round((rating - 0.06) * 100) / 100;

  const spark = (base: number, slope: number, variance: number): number[] => {
    const r = seeded(Math.round(base) + safeDays);
    return Array.from({ length: 12 }, (_, i) => Math.max(0, Math.round((base + (i / 11) * slope + (r() - 0.5) * variance) * 100) / 100));
  };

  const kpis: OverviewKpi[] = [
    { key: "revenue", label: "Estimasi pendapatan", value: totalRevenue, format: "currency", delta: trendPercent(totalRevenue, prevRevenue), trend: spark(9_000_000, 5_400_000, 2_600_000), hint: "Total nilai booking selesai pada rentang tanggal terpilih." },
    { key: "bookings", label: "Booking selesai", value: bookingsDone, format: "number", delta: trendPercent(bookingsDone, prevBookings), trend: spark(230, 70, 30), hint: "Booking berstatus COMPLETED, tidak termasuk pembatalan." },
    { key: "customers", label: "Pelanggan baru", value: newCustomers, format: "number", delta: trendPercent(newCustomers, prevNewCustomers), trend: spark(42, 24, 12), hint: "Pelanggan yang pertama kali tercatat pada rentang ini." },
    { key: "rating", label: "Rating rata-rata", value: rating, format: "rating", delta: trendPercent(rating, prevRating), trend: spark(4.6, 0.18, 0.12), hint: "Rata-rata ulasan publik yang tayang di profil bisnis." },
  ];

  const all = makeDemoInsights(now);
  const topServices = SERVICE_SEEDS.slice(0, 6).map((s, i) => ({
    name: s.name,
    bookings: [84, 61, 58, 47, 39, 22][i] ?? 10,
    revenue: s.price * ([84, 61, 58, 47, 39, 22][i] ?? 10),
  })).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

  const activity = all
    .filter((i) => i.type === "bookings" || i.type === "reviews")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6)
    .map((i) => ({ id: i.id, type: i.type, title: i.title, detail: `${i.subtitle} · ${i.status}`, at: i.date }));

  return {
    mode: "demo",
    generatedAt: new Date().toISOString(),
    range: { days: safeDays, from, to },
    business: { name: "Aurora Beauty Studio", city: "Sidoarjo", plan: "Growth (demo)" },
    kpis,
    revenueSeries,
    statusBreakdown: [
      { label: "Selesai", value: 68 },
      { label: "Terkonfirmasi", value: 18 },
      { label: "Menunggu", value: 8 },
      { label: "Dibatalkan", value: 6 },
    ],
    topServices,
    channels: [
      { label: "Online", value: 62 },
      { label: "Manual staf", value: 24 },
      { label: "Walk-in", value: 14 },
    ],
    activity,
    alerts: [
      { level: "info", title: "Halaman demo", message: "Data yang tampil adalah fixture demo Aurora Beauty Studio. Login sebagai staf bisnis untuk melihat data nyata." },
      { level: "warn", title: "1 ulasan dilaporkan", message: "Ulasan 2 bintang untuk Creambath & Pijat Kepala menunggu moderasi." },
      { level: "success", title: "Ruang privat optimal", message: "Hair Spa menyumbang 18% pendapatan dengan utilisasi 86% pada akhir pekan." },
    ].slice(0, 2 + (safeDays >= 14 ? 1 : 0)),
    notice: "Mode demo — tidak ada data bisnis asli yang dibaca.",
  };
}

// ───────────────────────── Galeri media demo ─────────────────────────

type ArtworkSpec = { label: string; from: string; to: string; accent: string; motif: "waves" | "rings" | "grid" | "blob" };

function artworkSvg(spec: ArtworkSpec): string {
  let shapes = "";
  if (spec.motif === "waves") {
    shapes = `<path d="M0 380 C 220 280 360 500 620 390 S 1020 300 1200 420 L1200 800 L0 800 Z" fill="${spec.accent}" opacity=".35"/><path d="M0 470 C 260 380 420 590 700 470 S 1040 420 1200 520 L1200 800 L0 800 Z" fill="#ffffff" opacity=".10"/>`;
  } else if (spec.motif === "rings") {
    shapes = `<circle cx="900" cy="280" r="240" fill="none" stroke="${spec.accent}" stroke-width="42" opacity=".55"/><circle cx="900" cy="280" r="150" fill="none" stroke="#ffffff" stroke-width="18" opacity=".35"/><circle cx="240" cy="220" r="96" fill="${spec.accent}" opacity=".40"/>`;
  } else if (spec.motif === "grid") {
    shapes = `<g opacity=".28" fill="#ffffff"><rect x="650" y="150" width="120" height="120" rx="28"/><rect x="800" y="150" width="120" height="120" rx="28"/><rect x="950" y="150" width="120" height="120" rx="28"/><rect x="800" y="300" width="120" height="120" rx="28"/><rect x="950" y="300" width="120" height="120" rx="28"/></g><circle cx="250" cy="330" r="130" fill="${spec.accent}" opacity=".45"/>`;
  } else {
    shapes = `<path d="M760 140 C 990 120 1100 280 1020 440 C 950 580 760 590 640 470 C 520 350 560 160 760 140 Z" fill="${spec.accent}" opacity=".55"/><path d="M180 520 C 300 430 430 470 470 590 C 400 690 220 700 130 630 Z" fill="#ffffff" opacity=".16"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" role="img" aria-label="${escapeXml(spec.label)}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${spec.from}"/><stop offset="1" stop-color="${spec.to}"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/>${shapes}<text x="64" y="722" font-family="Inter,Arial,sans-serif" font-size="44" font-weight="700" fill="rgba(255,255,255,.94)">${escapeXml(spec.label)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_MEDIA_COUNT = 12;

type MediaSeed = {
  name: string;
  kind: MediaKindConcrete;
  mime: string;
  sizeBytes: number;
  daysAgo: number;
  hour: number;
  source: string;
  description: string;
  caption: string;
  tags: string[];
  art: ArtworkSpec;
};

const MEDIA_SEEDS: MediaSeed[] = [
  { name: "aurora-hero-interior.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 412_800, daysAgo: 0, hour: 9, source: "Galeri demo", description: "Area resepsionis Aurora Beauty Studio dengan pencahayaan hangat.", caption: "Resepsionis Aurora Beauty Studio — Sidoarjo.", tags: ["interior", "resepsionis", "branding"], art: { label: "Aurora Beauty Studio", from: "#6d28d9", to: "#db2777", accent: "#fbbf24", motif: "waves" } },
  { name: "hair-coloring-before-after.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 856_200, daysAgo: 1, hour: 14, source: "Layanan · Hair Coloring", description: "Dokumentasi hasil pewarnaan rambut oleh Rangga Wijaya.", caption: "Hasil Hair Coloring — warna ash balayage.", tags: ["hair-color", "before-after", "rambut"], art: { label: "Hair Coloring", from: "#7c3aed", to: "#c026d3", accent: "#f472b6", motif: "blob" } },
  { name: "facial-brightening-room.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 614_400, daysAgo: 2, hour: 11, source: "Layanan · Facial Brightening", description: "Ruang perawatan wajah dengan kursi recliner dan aroma diffuser.", caption: "Ruang Facial Brightening sebelum sesi pertama.", tags: ["facial", "ruang-perawatan", "interior"], art: { label: "Facial Room", from: "#0e7490", to: "#2563eb", accent: "#67e8f9", motif: "rings" } },
  { name: "hair-spa-private-room.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 733_000, daysAgo: 4, hour: 10, source: "Layanan · Hair Spa", description: "Ruang privat Hair Spa dengan dua kursi dan handuk hangat.", caption: "Ruang privat Hair Spa siap menerima tamu.", tags: ["hair-spa", "ruang-privat", "interior"], art: { label: "Private Hair Spa", from: "#5b21b6", to: "#0f766e", accent: "#a7f3d0", motif: "rings" } },
  { name: "promo-desember-2026.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 298_500, daysAgo: 6, hour: 8, source: "Promosi", description: "Poster promo paket akhir tahun: Hemat 20% untuk Hair Coloring + Hair Spa.", caption: "Promo Desember — Hemat 20% paket warna & spa.", tags: ["promo", "poster", "desember"], art: { label: "Promo Desember 20%", from: "#be123c", to: "#f59e0b", accent: "#fde68a", motif: "grid" } },
  { name: "testimoni-video-klien.svg", kind: "video", mime: "video/mp4", sizeBytes: 8_945_600, daysAgo: 8, hour: 16, source: "Ulasan pelanggan", description: "Poster video testimoni klien setelah treatment Hair Smoothing.", caption: "Cuplikan video testimoni Melati Kusuma (poster).", tags: ["testimoni", "video", "smoothing"], art: { label: "Video Testimoni", from: "#1d4ed8", to: "#0f172a", accent: "#38bdf8", motif: "waves" } },
  { name: "podcast-perawatan-rambut.svg", kind: "audio", mime: "audio/mpeg", sizeBytes: 3_214_000, daysAgo: 9, hour: 13, source: "Edukasi", description: "Episode podcast singkat: merawat rambut setelah coloring.", caption: "Audio edukasi 8 menit — perawatan pasca coloring.", tags: ["audio", "edukasi", "podcast"], art: { label: "Podcast Rambut Sehat", from: "#065f46", to: "#155e75", accent: "#facc15", motif: "grid" } },
  { name: "daftar-harga-layanan.svg", kind: "document", mime: "image/svg+xml", sizeBytes: 182_400, daysAgo: 12, hour: 9, source: "Dokumen", description: "Pratinjau halaman daftar harga layanan Aurora Beauty Studio.", caption: "Dokumen daftar harga layanan — pratinjau.", tags: ["dokumen", "harga", "layanan"], art: { label: "Daftar Harga", from: "#334155", to: "#0f172a", accent: "#e2e8f0", motif: "grid" } },
  { name: "nail-art-gallery.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 524_288, daysAgo: 15, hour: 12, source: "Layanan · Manicure", description: "Inspirasi nail art untuk sesi Manicure & Pedicure.", caption: "Galeri nail art — koleksi warna pastel.", tags: ["nail-art", "kuku", "galeri"], art: { label: "Nail Art", from: "#db2777", to: "#f59e0b", accent: "#fbcfe8", motif: "blob" } },
  { name: "bridal-look-lookbook.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 1_204_000, daysAgo: 19, hour: 10, source: "Layanan · Paket Pengantin", description: "Lookbook rias pengantin koleksi Aurora.", caption: "Lookbook pengantin Aurora 2026.", tags: ["bridal", "pengantin", "lookbook"], art: { label: "Bridal Lookbook", from: "#9d174d", to: "#7e22ce", accent: "#f9a8d4", motif: "rings" } },
  { name: "barber-studio-corner.svg", kind: "image", mime: "image/svg+xml", sizeBytes: 705_600, daysAgo: 23, hour: 15, source: "Galeri demo", description: "Sudut barber dengan cermin bulat dan lampu vintage.", caption: "Sudut barber studio.", tags: ["barber", "interior"], art: { label: "Barber Corner", from: "#0f766e", to: "#111827", accent: "#f59e0b", motif: "waves" } },
  { name: "sop-kebersihan-studio.svg", kind: "document", mime: "application/pdf", sizeBytes: 2_480_000, daysAgo: 27, hour: 9, source: "Dokumen", description: "Pratinjau SOP kebersihan alat dan ruang perawatan.", caption: "Dokumen SOP kebersihan studio (pratinjau).", tags: ["dokumen", "sop", "kebersihan"], art: { label: "SOP Kebersihan", from: "#1e3a8a", to: "#0f172a", accent: "#93c5fd", motif: "grid" } },
];

/** Katalog media demo (12 item) dengan tanggal relatif terhadap `now`. */
export function buildDemoMedia(now: Date = new Date()): MediaItem[] {
  return MEDIA_SEEDS.map((m, i) => ({
    id: `demo-media-${i + 1}`,
    name: m.name,
    kind: m.kind,
    mime: m.mime,
    sizeBytes: m.sizeBytes,
    createdAt: isoAt(now, m.daysAgo, m.hour, 20),
    source: m.source,
    description: m.description,
    caption: m.caption,
    url: artworkSvg(m.art),
    tags: m.tags,
    width: 1200,
    height: 800,
  }));
}

export type MediaFilterInput = {
  q?: string | null;
  kind?: MediaKind;
  mime?: string | null;
  minSize?: number | null;
  maxSize?: number | null;
  from?: string | null;
  to?: string | null;
  sort?: MediaSort;
  page?: number;
  pageSize?: number;
};

function dateInRange(iso: string, from: string | null | undefined, to: string | null | undefined): boolean {
  const d = iso.slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

/** Filter + sort + paginasi generik untuk katalog media (dipakai mode demo & live). */
export function applyMediaFilters(
  all: MediaItem[],
  params: MediaFilterInput,
  options: { mode: "live" | "demo"; notice?: string; now: Date },
): MediaResponse {
  const counts: Record<MediaKind, number> = { all: all.length, image: 0, video: 0, audio: 0, document: 0 };
  for (const m of all) counts[m.kind]++;

  const q = (params.q ?? "").trim().slice(0, 100);
  const kind: MediaKind = params.kind ?? "all";
  const mime = (params.mime ?? "").trim().toLowerCase() || null;
  const minSize = params.minSize ?? null;
  const maxSize = params.maxSize ?? null;
  const sort: MediaSort = params.sort ?? "recent";
  const range = validateDateRange(params.from, params.to);

  let items = all;
  if (kind !== "all") items = items.filter((m) => m.kind === kind);
  if (mime) items = items.filter((m) => m.mime.toLowerCase().startsWith(mime));
  if (minSize !== null) items = items.filter((m) => m.sizeBytes >= minSize);
  if (maxSize !== null) items = items.filter((m) => m.sizeBytes <= maxSize);
  if (range.ok) {
    items = items.filter((m) => dateInRange(m.createdAt, range.fromDate, range.toDate));
  }
  if (q) {
    items = items
      .map((m) => ({
        m,
        score: Math.max(
          fuzzyScore(q, m.name).score * 1.2,
          fuzzyScore(q, m.description).score,
          fuzzyScore(q, m.caption).score,
          fuzzyScore(q, m.tags.join(" ")).score * 0.9,
          fuzzyScore(q, m.source).score * 0.8,
        ),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.m);
  }
  // Urutan akhir: saat ada query teks, sort "recent" mempertahankan relevansi;
  // sort eksplisit lain (oldest/largest/smallest) selalu diterapkan.
  if (sort === "oldest") items = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  else if (sort === "largest") items = [...items].sort((a, b) => b.sizeBytes - a.sizeBytes);
  else if (sort === "smallest") items = [...items].sort((a, b) => a.sizeBytes - b.sizeBytes);
  else if (!q) items = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const page = Math.max(1, Math.trunc(params.page ?? 1));
  const pageSize = Math.min(60, Math.max(1, Math.trunc(params.pageSize ?? 8)));
  const paged = paginateArray(items, page, pageSize);

  return {
    mode: options.mode,
    generatedAt: new Date().toISOString(),
    items: paged.items,
    pagination: paged.meta,
    counts,
    filters: { q, kind, mime, minSize, maxSize, from: range.ok ? range.fromDate : null, to: range.ok ? range.toDate : null, sort },
    ...(options.notice ? { notice: options.notice } : {}),
  };
}

export function filterDemoMedia(params: MediaFilterInput, now: Date = new Date()): MediaResponse {
  return applyMediaFilters(buildDemoMedia(now), params, { mode: "demo", now });
}

// ───────────────────────── Dataset ekspor demo ─────────────────────────

export function buildDemoExportDataset(
  scope: ExportScope,
  range: { from: string | null; to: string | null },
  now: Date = new Date(),
): ExportDataset {
  const generatedAt = new Date().toISOString();
  const items = makeDemoInsights(now);
  const inRange = (iso: string): boolean => {
    const d = dateKey(iso);
    if (range.from && d < range.from) return false;
    if (range.to && d > range.to) return false;
    return true;
  };
  if (scope === "media") {
    const media = buildDemoMedia(now).filter((m) => inRange(m.createdAt));
    return datasetFromMedia(media, generatedAt, range, "demo");
  }
  const filtered = items.filter((i) => inRange(i.date));
  return datasetFromItems(filtered, scope, generatedAt, range, "demo");
}

/** Ringkasan jumlah baris tiap cakupan ekspor untuk pratinjau di UI. */
export function demoExportCounts(range: { from: string | null; to: string | null }, now: Date = new Date()): Record<ExportScope, number> {
  const items = makeDemoInsights(now);
  const media = buildDemoMedia(now);
  const inRange = (iso: string): boolean => {
    const d = dateKey(iso);
    if (range.from && d < range.from) return false;
    if (range.to && d > range.to) return false;
    return true;
  };
  const fitems = items.filter((i) => inRange(i.date));
  return {
    all: fitems.length,
    bookings: fitems.filter((i) => i.type === "bookings").length,
    services: fitems.filter((i) => i.type === "services").length,
    customers: fitems.filter((i) => i.type === "customers").length,
    reviews: fitems.filter((i) => i.type === "reviews").length,
    media: media.filter((m) => inRange(m.createdAt)).length,
  };
}

export { ALL_TYPES as DEMO_INSIGHT_TYPES };
