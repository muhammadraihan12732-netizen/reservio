/** Template default. Dapat ditimpa per bisnis lewat tabel notification_templates. */
export const TEMPLATE_KEYS = [
  "email_verification",
  "password_reset",
  "staff_invitation",
  "booking_created",
  "booking_confirmed",
  "booking_reminder",
  "payment_reminder",
  "payment_received",
  "booking_cancelled",
  "booking_rescheduled",
  "booking_expired",
  "refund_processed",
  "review_request",
  "new_booking_business",
  "subscription_renewal",
  "subscription_activated",
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export type TemplateDef = { label: string; subject: string; title: string; body: string };

export const DEFAULT_TEMPLATES: Record<TemplateKey, TemplateDef> = {
  email_verification: {
    label: "Verifikasi email",
    subject: "Verifikasi email Reservio Anda",
    title: "Verifikasi email",
    body: "Halo {{name}}, klik tombol di bawah untuk memverifikasi alamat email Anda. Tautan berlaku 24 jam.",
  },
  password_reset: {
    label: "Reset kata sandi",
    subject: "Atur ulang kata sandi Reservio",
    title: "Atur ulang kata sandi",
    body: "Halo {{name}}, kami menerima permintaan untuk mengatur ulang kata sandi Anda. Tautan berlaku 1 jam.",
  },
  staff_invitation: {
    label: "Undangan staf",
    subject: "Anda diundang bergabung ke {{business}}",
    title: "Undangan bergabung ke {{business}}",
    body: "{{inviter}} mengundang Anda sebagai {{role}} di {{business}}. Tautan berlaku 7 hari.",
  },
  booking_created: {
    label: "Booking dibuat",
    subject: "Booking {{reference}} dibuat",
    title: "Booking dibuat",
    body: "Booking {{service}} di {{business}} pada {{datetime}} telah dibuat. Referensi: {{reference}}. {{paymentNote}}",
  },
  booking_confirmed: {
    label: "Konfirmasi booking",
    subject: "Booking {{reference}} terkonfirmasi",
    title: "Booking terkonfirmasi",
    body: "Booking {{service}} di {{business}} pada {{datetime}} telah terkonfirmasi. Tunjukkan QR booking {{reference}} saat tiba.",
  },
  booking_reminder: {
    label: "Pengingat booking",
    subject: "Pengingat: {{service}} pada {{datetime}}",
    title: "Pengingat booking",
    body: "Pengingat: Anda memiliki booking {{service}} di {{business}} pada {{datetime}} (ref {{reference}}).",
  },
  payment_reminder: {
    label: "Pengingat pembayaran",
    subject: "Selesaikan pembayaran booking {{reference}}",
    title: "Selesaikan pembayaran",
    body: "Booking {{service}} pada {{datetime}} akan kedaluwarsa pukul {{expires}} jika belum dibayar ({{amount}}).",
  },
  payment_received: {
    label: "Pembayaran diterima",
    subject: "Pembayaran {{amount}} diterima",
    title: "Pembayaran diterima",
    body: "Pembayaran {{amount}} untuk booking {{reference}} telah kami terima. Terima kasih!",
  },
  booking_cancelled: {
    label: "Pembatalan booking",
    subject: "Booking {{reference}} dibatalkan",
    title: "Booking dibatalkan",
    body: "Booking {{service}} pada {{datetime}} telah dibatalkan. {{refundNote}}",
  },
  booking_rescheduled: {
    label: "Perubahan jadwal",
    subject: "Jadwal booking {{reference}} diubah",
    title: "Jadwal booking diubah",
    body: "Booking {{service}} dipindahkan ke {{datetime}}.",
  },
  booking_expired: {
    label: "Booking kedaluwarsa",
    subject: "Booking {{reference}} kedaluwarsa",
    title: "Booking kedaluwarsa",
    body: "Booking {{service}} pada {{datetime}} dibatalkan otomatis karena pembayaran tidak diselesaikan tepat waktu.",
  },
  refund_processed: {
    label: "Refund diproses",
    subject: "Refund {{amount}} untuk {{reference}}",
    title: "Refund diproses",
    body: "Refund sebesar {{amount}} untuk booking {{reference}} telah diproses. Dana dapat memerlukan beberapa hari kerja untuk masuk.",
  },
  review_request: {
    label: "Permintaan ulasan",
    subject: "Bagaimana pengalaman Anda di {{business}}?",
    title: "Beri ulasan",
    body: "Terima kasih telah mengunjungi {{business}}. Bagikan pengalaman Anda untuk layanan {{service}}.",
  },
  new_booking_business: {
    label: "Booking baru (untuk bisnis)",
    subject: "Booking baru {{reference}}",
    title: "Booking baru",
    body: "{{customer}} membuat booking {{service}} pada {{datetime}} (ref {{reference}}).",
  },
  subscription_renewal: {
    label: "Pengingat perpanjangan langganan",
    subject: "Langganan {{plan}} segera berakhir",
    title: "Perpanjang langganan",
    body: "Langganan {{plan}} untuk {{business}} berakhir pada {{date}}. Perpanjang agar fitur tidak turun ke paket Free.",
  },
  subscription_activated: {
    label: "Langganan aktif",
    subject: "Paket {{plan}} aktif",
    title: "Paket {{plan}} aktif",
    body: "Paket {{plan}} untuk {{business}} aktif hingga {{date}}.",
  },
};
