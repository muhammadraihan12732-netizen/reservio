export type LimitKey = "branches" | "staff" | "services" | "resources" | "bookingsPerMonth";
export type PlanLimits = Record<LimitKey, number>; // -1 = tidak terbatas

export const LIMIT_LABEL: Record<LimitKey, string> = {
  branches: "cabang",
  staff: "staf",
  services: "layanan",
  resources: "resource",
  bookingsPerMonth: "booking per bulan",
};

export const DEFAULT_PLANS = [
  {
    key: "FREE",
    name: "Free",
    description: "Untuk usaha kecil yang baru mulai.",
    priceMonthly: 0,
    priceYearly: 0,
    trialDays: 0,
    sortOrder: 0,
    limits: { branches: 1, staff: 2, services: 5, resources: 3, bookingsPerMonth: 50 } satisfies PlanLimits,
    features: ["1 cabang", "2 staf", "5 layanan", "3 resource", "50 booking/bulan", "Halaman booking publik, kupon, analitik & ekspor laporan", "Notifikasi email"],
  },
  {
    key: "PRO",
    name: "Pro",
    description: "Untuk bisnis berkembang dengan banyak staf dan cabang.",
    priceMonthly: 149_000,
    priceYearly: 1_490_000,
    trialDays: 14,
    sortOrder: 1,
    limits: { branches: 5, staff: 20, services: 50, resources: 30, bookingsPerMonth: 1000 } satisfies PlanLimits,
    features: ["5 cabang", "20 staf", "50 layanan", "30 resource", "1.000 booking/bulan", "Semua fitur Free", "Uji coba 14 hari"],
  },
  {
    key: "ENTERPRISE",
    name: "Enterprise",
    description: "Tanpa batas untuk jaringan bisnis skala besar.",
    priceMonthly: 499_000,
    priceYearly: 4_990_000,
    trialDays: 0,
    sortOrder: 2,
    limits: { branches: -1, staff: -1, services: -1, resources: -1, bookingsPerMonth: -1 } satisfies PlanLimits,
    features: ["Cabang, staf, layanan & resource tanpa batas", "Booking tanpa batas", "Semua fitur Pro"],
  },
] as const;

export const FREE_PERIOD_YEARS = 10;
export const PAST_DUE_GRACE_DAYS = 3;
export const RENEWAL_NOTICE_DAYS = 3;
