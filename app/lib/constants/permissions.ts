/**
 * Katalog permission + pemetaan role → permission.
 * Ini adalah sumber kebenaran untuk seeding tabel `permissions` dan `role_permissions`.
 * Otorisasi saat runtime membaca permission dari database (via membership), bukan dari nama role.
 */

export const PERMISSION_CATALOG = {
  // Bisnis
  "business:read": "Melihat profil bisnis",
  "business:update": "Mengubah profil bisnis",
  "branch:manage": "Mengelola cabang & jam operasional",
  "service:manage": "Mengelola layanan, kategori & resource",
  "staff:read": "Melihat staf",
  "staff:manage": "Mengelola staf, undangan & jadwal staf",
  "schedule:read": "Melihat jadwal",
  "schedule:manage": "Mengelola jadwal, libur & blok waktu",
  // Booking
  "booking:read": "Melihat booking",
  "booking:create": "Membuat booking manual",
  "booking:manage": "Mengelola, mengubah jadwal & membatalkan booking",
  "booking:checkin": "Check-in pelanggan",
  "booking:complete": "Menyelesaikan layanan",
  // Pembayaran
  "payment:read": "Melihat pembayaran & invoice",
  "payment:manage": "Mencatat pembayaran manual",
  "refund:manage": "Memproses refund",
  // CRM
  "customer:read": "Melihat pelanggan",
  "customer:manage": "Mengelola pelanggan, tag, catatan & blacklist",
  "promotion:manage": "Mengelola kupon & promosi",
  "review:manage": "Moderasi & membalas ulasan",
  // Laporan & pengaturan
  "analytics:read": "Melihat analitik",
  "report:export": "Mengekspor laporan",
  "settings:manage": "Mengubah pengaturan bisnis",
  "subscription:manage": "Mengelola langganan & tagihan",
  "audit:read": "Melihat audit log bisnis",
  // Pelanggan (global)
  "customer:booking": "Membuat & mengelola booking sendiri",
  "customer:review": "Menulis ulasan",
  // Platform
  "platform:manage": "Mengelola seluruh platform",
} as const;

export type Permission = keyof typeof PERMISSION_CATALOG;
export const ALL_PERMISSIONS = Object.keys(PERMISSION_CATALOG) as Permission[];

const BUSINESS_PERMS = ALL_PERMISSIONS.filter(
  (p) => !p.startsWith("platform:") && !p.startsWith("customer:booking") && p !== "customer:review",
);

export type RoleKey =
  | "SUPER_ADMIN"
  | "BUSINESS_OWNER"
  | "BUSINESS_ADMIN"
  | "MANAGER"
  | "STAFF"
  | "CUSTOMER";

export const ROLE_DEFINITIONS: Record<
  RoleKey,
  { name: string; description: string; scope: "PLATFORM" | "BUSINESS"; permissions: Permission[] }
> = {
  SUPER_ADMIN: {
    name: "Super Admin",
    description: "Mengelola seluruh platform, bisnis, pengguna, langganan, dan audit log.",
    scope: "PLATFORM",
    permissions: ALL_PERMISSIONS,
  },
  BUSINESS_OWNER: {
    name: "Pemilik Bisnis",
    description: "Akses penuh atas bisnisnya sendiri, termasuk langganan.",
    scope: "BUSINESS",
    permissions: BUSINESS_PERMS,
  },
  BUSINESS_ADMIN: {
    name: "Admin Bisnis",
    description: "Mengelola operasional bisnis (tanpa langganan).",
    scope: "BUSINESS",
    permissions: BUSINESS_PERMS.filter((p) => p !== "subscription:manage"),
  },
  MANAGER: {
    name: "Manajer",
    description: "Mengawasi jadwal, reservasi, staf, dan laporan operasional.",
    scope: "BUSINESS",
    permissions: [
      "business:read",
      "staff:read",
      "schedule:read",
      "schedule:manage",
      "booking:read",
      "booking:create",
      "booking:manage",
      "booking:checkin",
      "booking:complete",
      "payment:read",
      "customer:read",
      "review:manage",
      "analytics:read",
      "report:export",
    ],
  },
  STAFF: {
    name: "Staf",
    description: "Melihat jadwal pribadi, booking yang ditugaskan, check-in, dan menyelesaikan layanan.",
    scope: "BUSINESS",
    permissions: ["business:read", "schedule:read", "booking:read", "booking:checkin", "booking:complete"],
  },
  CUSTOMER: {
    name: "Pelanggan",
    description: "Memesan layanan, membayar, mengelola booking, dan memberi ulasan.",
    scope: "PLATFORM",
    permissions: ["customer:booking", "customer:review"],
  },
};

/** Role yang boleh diberikan pemilik/admin saat mengundang staf. */
export const INVITABLE_ROLES: RoleKey[] = ["BUSINESS_ADMIN", "MANAGER", "STAFF"];
