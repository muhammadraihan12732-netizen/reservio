import type { Permission } from "./permissions";

export type NavItem = {
  to: string;
  label: string;
  icon: string; // nama ikon Lucide, di-resolve di komponen sidebar
  end?: boolean;
  permission?: Permission;
};

export const CUSTOMER_NAV: NavItem[] = [
  { to: "/account", label: "Ringkasan", icon: "LayoutDashboard", end: true },
  { to: "/account/bookings", label: "Booking Saya", icon: "CalendarCheck" },
  { to: "/account/calendar", label: "Kalender", icon: "CalendarDays" },
  { to: "/account/payments", label: "Pembayaran", icon: "CreditCard" },
  { to: "/account/invoices", label: "Invoice", icon: "FileText" },
  { to: "/account/notifications", label: "Notifikasi", icon: "Bell" },
  { to: "/account/reviews", label: "Ulasan", icon: "Star" },
  { to: "/account/profile", label: "Profil", icon: "UserCog" },
];

export const BUSINESS_NAV: NavItem[] = [
  { to: "/business", label: "Ringkasan", icon: "LayoutDashboard", end: true },
  { to: "/business/bookings", label: "Booking", icon: "CalendarCheck", permission: "booking:read" },
  { to: "/business/calendar", label: "Kalender", icon: "CalendarDays", permission: "schedule:read" },
  { to: "/business/checkin", label: "Check-in", icon: "ScanLine", permission: "booking:checkin" },
  { to: "/business/services", label: "Layanan", icon: "Scissors", permission: "service:manage" },
  { to: "/business/branches", label: "Cabang", icon: "Store", permission: "branch:manage" },
  { to: "/business/staff", label: "Staf", icon: "Users", permission: "staff:read" },
  { to: "/business/schedule", label: "Jadwal Kerja", icon: "Clock", permission: "schedule:read" },
  { to: "/business/customers", label: "Pelanggan", icon: "Contact", permission: "customer:read" },
  { to: "/business/payments", label: "Pembayaran", icon: "Wallet", permission: "payment:read" },
  { to: "/business/promotions", label: "Promosi", icon: "Ticket", permission: "promotion:manage" },
  { to: "/business/reviews", label: "Ulasan", icon: "Star", permission: "review:manage" },
  { to: "/business/analytics", label: "Analitik", icon: "BarChart3", permission: "analytics:read" },
  { to: "/business/reports", label: "Laporan", icon: "FileDown", permission: "report:export" },
  { to: "/business/subscription", label: "Langganan", icon: "Gem", permission: "subscription:manage" },
  { to: "/business/settings", label: "Pengaturan", icon: "Settings", permission: "settings:manage" },
];

export const ADMIN_NAV: NavItem[] = [
  { to: "/admin", label: "Ringkasan", icon: "LayoutDashboard", end: true },
  { to: "/admin/businesses", label: "Bisnis", icon: "Store" },
  { to: "/admin/users", label: "Pengguna", icon: "Users" },
  { to: "/admin/subscriptions", label: "Langganan", icon: "Gem" },
  { to: "/admin/transactions", label: "Transaksi", icon: "Wallet" },
  { to: "/admin/analytics", label: "Analitik", icon: "BarChart3" },
  { to: "/admin/reviews", label: "Moderasi Ulasan", icon: "MessageSquareWarning" },
  { to: "/admin/audit-logs", label: "Audit Log", icon: "ScrollText" },
  { to: "/admin/health", label: "Kesehatan Sistem", icon: "Activity" },
  { to: "/admin/settings", label: "Konfigurasi", icon: "Settings" },
];
