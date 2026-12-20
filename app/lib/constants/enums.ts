/**
 * Salinan nilai enum Prisma untuk dipakai di komponen klien
 * (agar @prisma/client tidak ikut ter-bundle ke browser).
 */
export type BadgeTone = "default" | "success" | "warning" | "danger" | "info" | "muted";

export const BOOKING_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Menunggu", tone: "warning" },
  CONFIRMED: { label: "Terkonfirmasi", tone: "info" },
  CHECKED_IN: { label: "Check-in", tone: "default" },
  COMPLETED: { label: "Selesai", tone: "success" },
  CANCELLED: { label: "Dibatalkan", tone: "danger" },
  EXPIRED: { label: "Kedaluwarsa", tone: "muted" },
  NO_SHOW: { label: "Tidak hadir", tone: "danger" },
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  NOT_REQUIRED: { label: "Bayar di tempat", tone: "muted" },
  UNPAID: { label: "Belum dibayar", tone: "warning" },
  PARTIALLY_PAID: { label: "Dibayar sebagian", tone: "info" },
  PAID: { label: "Lunas", tone: "success" },
  PARTIALLY_REFUNDED: { label: "Refund sebagian", tone: "muted" },
  REFUNDED: { label: "Direfund", tone: "muted" },
};

export const PAYMENT_RECORD_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Menunggu", tone: "warning" },
  PAID: { label: "Berhasil", tone: "success" },
  FAILED: { label: "Gagal", tone: "danger" },
  EXPIRED: { label: "Kedaluwarsa", tone: "muted" },
  CANCELLED: { label: "Dibatalkan", tone: "muted" },
};

export const REFUND_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Diproses", tone: "warning" },
  PROCESSED: { label: "Berhasil", tone: "success" },
  FAILED: { label: "Gagal", tone: "danger" },
};

export const BUSINESS_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Menunggu", tone: "warning" },
  ACTIVE: { label: "Aktif", tone: "success" },
  SUSPENDED: { label: "Ditangguhkan", tone: "danger" },
};

export const SUBSCRIPTION_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  TRIALING: { label: "Masa percobaan", tone: "info" },
  ACTIVE: { label: "Aktif", tone: "success" },
  PAST_DUE: { label: "Jatuh tempo", tone: "warning" },
  CANCELLED: { label: "Dibatalkan", tone: "muted" },
  EXPIRED: { label: "Berakhir", tone: "danger" },
};

export const REVIEW_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PUBLISHED: { label: "Tampil", tone: "success" },
  PENDING: { label: "Menunggu", tone: "warning" },
  HIDDEN: { label: "Disembunyikan", tone: "muted" },
};

export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  BUSINESS_OWNER: "Pemilik",
  BUSINESS_ADMIN: "Admin",
  MANAGER: "Manajer",
  STAFF: "Staf",
  CUSTOMER: "Pelanggan",
};

export const PAYMENT_MODE_LABEL: Record<string, string> = {
  NONE: "Bayar di tempat",
  DEPOSIT: "Deposit",
  FULL: "Bayar penuh",
};

export const BLOCK_TYPE_LABEL: Record<string, string> = {
  HOLIDAY: "Libur",
  BLOCK: "Blok waktu",
  LEAVE: "Cuti staf",
};

export const ACTIVE_BOOKING_STATUSES = ["PENDING", "CONFIRMED", "CHECKED_IN"] as const;
