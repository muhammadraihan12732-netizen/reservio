# Arsitektur

Reservio adalah **modular monolith**: satu aplikasi Remix, satu database PostgreSQL, satu proses worker. Tidak ada microservice —
batas antar-fitur dijaga oleh struktur folder dan aturan impor, bukan oleh jaringan.

```
Browser ──► routes/  (tipis: parse input → panggil modul → render)
                │
                ▼
            modules/<fitur>/*.server.ts   logika domain, transaksi, otorisasi data
            modules/<fitur>/*.schema.ts   skema Zod untuk input
            modules/bookings/bookings.rules.ts, lib/utils/intervals.ts   aturan MURNI (tanpa I/O, dapat diuji unit)
                │
                ▼
            services/  adaptor integrasi (Midtrans/mock, Resend, WhatsApp, S3/disk, QR, CSV/XLSX/PDF)
            lib/       infrastruktur (Prisma, sesi/RBAC, env, rate-limit, audit, util)
                │
                ▼
            PostgreSQL (+ constraint SQL)         jobs/worker.server.ts ──► modules/*
```

Aturan: `routes` tidak berisi logika bisnis; `modules` tidak mengimpor `routes`; kode `*.server.ts` tidak pernah dijalankan di browser
(Remix membuang `loader`/`action` dari bundel klien, sehingga impor `.server` hanya boleh dipakai di dalamnya).

## Alur request

1. **Loader/action** memanggil `requireUser` / `requireBusiness(request, "permission")` / `requireSuperAdmin`.
   `requireBusiness` mengembalikan konteks tenant `{ user, businessId, timezone, roleKey, can(), staffProfileId, … }`.
   `businessId` **selalu** berasal dari sesi/cookie bisnis aktif yang divalidasi terhadap keanggotaan, tidak pernah dari body/query.
2. Input divalidasi Zod di server (`parseForm`). Validasi klien hanya kenyamanan.
3. Mutasi dibungkus `safeAction`: galat domain yang *aman ditampilkan* (`BookingError`, `PlanLimitError`, `AuthError`, `AdminError`, …)
   menjadi pesan toast/inline; galat lain dicatat dan dijawab generik 500 tanpa membocorkan detail.
4. Mutasi dari UI memakai `ActionForm` (fetcher + `intent` tersembunyi) sehingga halaman tidak reload; respons `{ ok: true, message }` atau
   `{ ok: false, error, fieldErrors }` dirender sebagai toast dan galat per-field. Setiap tombol terhubung ke action nyata.
5. Perubahan penting ditulis ke `AuditLog` (siapa, apa, entitas, sebelum/sesudah ringkas).

## Multi-tenant & RBAC

- Isolasi: baris tenant dibatasi `businessId` pada **setiap** query modul. Rute detail (`/business/bookings/:id`) memuat entitas dengan
  `{ id, businessId }`, bukan `id` saja, sehingga ID bisnis lain terlihat sebagai 404.
- Izin disimpan di database (`Permission`, `RolePermission`) dan dibaca dari keanggotaan; kode tidak membandingkan nama role.
  Katalog + peta role ada di `app/lib/constants/permissions.ts` (SUPER_ADMIN, BUSINESS_OWNER, BUSINESS_ADMIN, MANAGER, STAFF, CUSTOMER).
- Staf tanpa `booking:manage` hanya melihat booking yang ditugaskan kepadanya (filter `staffProfileId`).
- Super admin berada di luar tenant (`requireSuperAdmin`), dan tindakannya masuk audit log.
- Sesi: token acak 256-bit di cookie bertanda tangan `HttpOnly`/`SameSite=Lax` (`Secure` di production, berlaku 30 hari); di database hanya disimpan **hash SHA-256**-nya. Kata sandi di-hash dengan scrypt.
  2FA TOTP opsional. Mutasi memeriksa `Origin` (`assertSameOrigin`); logout hanya lewat POST.

## Mesin booking

Tujuannya: **tidak pernah ada dua booking aktif pada staf/sumber daya yang sama di waktu yang bertumpuk**, bahkan saat ratusan permintaan datang bersamaan.

Lapisan pertahanan (dari atas ke bawah):

1. **Ketersediaan tampilan** (`modules/availability`): server menghitung slot dari jam operasional cabang, jadwal staf (tanpa jadwal pribadi ⇒ mengikuti jam cabang),
   hari libur/blok waktu, booking aktif, buffer, kapasitas, lead time, dan jarak maksimal pemesanan. Hanya untuk tampilan.
2. **Advisory lock** `pg_advisory_xact_lock` per bisnis-per-hari (`slotday:<bisnis>:<tanggal>`) di awal transaksi — pemesanan di hari yang sama diserialkan.
3. **Validasi ulang di dalam transaksi** (`resolveSlot`): slot dihitung ulang dari data terkini, harga dihitung ulang di server (kupon diterapkan di sini),
   booking `PENDING` yang kedaluwarsa dan beririsan disapu dulu.
4. **Exclusion constraint** `bookings_no_staff_overlap` — jaring pengaman terakhir; pelanggarannya (`23P01`) diubah menjadi `SlotTakenError`.
5. **Row lock** (`SELECT … FOR UPDATE`) untuk transisi status booking, dan pengulangan terbatas (maks. 4 kali) bila `reference`/`qrToken` acak kebetulan bertabrakan.

Siklus status (`bookings.rules.ts → TRANSITIONS`; transisi lain ditolak):

```
PENDING ──► CONFIRMED ──► CHECKED_IN ──► COMPLETED
   │            │              │
   ├► EXPIRED   ├► NO_SHOW     └► CANCELLED
   └► CANCELLED └► CANCELLED / COMPLETED
```

- Layanan gratis atau tanpa pembayaran: `CONFIRMED` langsung bila `autoConfirm` aktif, selain itu `PENDING` menunggu konfirmasi bisnis.
- Layanan berbayar (`FULL`/`DEPOSIT`): `PENDING` dengan `expiresAt = sekarang + bookingExpiryMin`; slot ditahan sampai dibayar atau kedaluwarsa.
- Pelanggan maksimal punya 3 booking `PENDING` aktif per bisnis; pelanggan di-*blacklist* tidak dapat memesan.
- Setiap perpindahan status menulis `BookingStatusHistory` (tampil sebagai timeline di UI).

**Pembatalan & refund.** Pelanggan hanya boleh membatalkan di luar `cancellationWindowHours` (default 2 jam). Persentase refund berasal dari
`refundTiers` bisnis (default: ≥48 jam 100%, ≥24 jam 50%, di bawahnya 0%) lewat `refundPercentFor`, lalu `allocateRefund` membagi nominal ke pembayaran
(terbaru dulu) tanpa melebihi sisa yang dapat di-refund. Pembatalan oleh bisnis dapat menetapkan persentase sendiri. Kupon dikembalikan saat batal/kedaluwarsa.

## Pembayaran

`services/payment.server.ts` mendefinisikan antarmuka `PaymentProvider` dengan tiga implementasi: **Midtrans** (Snap), **Mock** (dev), **Manual** (tunai/transfer yang dicatat staf).

Alur online:

1. `startBookingPayment` membuat `Payment(PENDING)` dengan `providerOrderId` & `idempotencyKey` unik, lalu meminta URL checkout ke provider.
   Memanggil ulang untuk booking yang sama memakai pembayaran tertunda yang masih berlaku (tidak membuat tagihan ganda).
2. Provider mengirim notifikasi ke `POST /api/webhooks/midtrans` (atau, untuk mock, halaman `/pay/mock/:orderId` memanggil jalur yang sama).
3. `handleProviderNotification`:
   - verifikasi **tanda tangan SHA-512** (`order_id + status_code + gross_amount + server_key`, dibandingkan *constant-time*) → 401 bila salah;
   - bandingkan **nominal** dengan yang tercatat → tolak bila berbeda;
   - **konfirmasi server-to-server** ke API status Midtrans (status di payload tidak dipercaya begitu saja);
   - catat `PaymentTransaction` dengan `eventKey` unik — kiriman ulang yang sama diabaikan (idempoten);
   - transisi di dalam transaksi + row lock: `PAID` ⇒ booking `CONFIRMED` (atau `paidAmount` bertambah untuk deposit).
4. **Pembayaran terlambat**: bila uang masuk setelah booking `EXPIRED`/`CANCELLED`, booking **tidak** dihidupkan kembali; sistem membuat refund otomatis penuh.
5. Saat pelanggan kembali dari gateway, `syncPendingPayments` menanyakan status ke provider tanpa menunggu webhook. Worker `reconcilePayments` melakukan hal yang sama untuk pembayaran `PENDING` berumur > 5 menit (jaga-jaga webhook hilang); `retryRefunds` mengulang refund otomatis yang tertunda karena gangguan gateway.

Provider mock hanya aktif bila `PAYMENT_PROVIDER=mock` **dan** bukan production — validasi `env.server.ts` menghentikan aplikasi bila `NODE_ENV=production` dengan mock,
dan halaman simulasi menjawab 404 di production.

## Langganan SaaS

Paket FREE / PRO / ENTERPRISE (`modules/subscriptions/plans.ts`). Bisnis baru mendapat trial PRO 14 hari lalu turun ke FREE bila tidak berlangganan.
Yang **ditegakkan** adalah batas numerik (`assertWithinLimit`): cabang, staf, layanan, resource, booking per bulan. Upgrade memerlukan pembayaran (Midtrans/mock)
dan **tidak dihitung prorata**; downgrade ditolak bila pemakaian melebihi batas paket tujuan; pembatalan berlaku di akhir periode. Worker `subscriptions` menangani
masa tenggang `PAST_DUE`, kedaluwarsa, dan pengingat perpanjangan. Super admin dapat mengatur paket/bisnis secara manual.

## Notifikasi

`services/notification.server.ts` menulis notifikasi in-app dan mengirim email (Resend) / WhatsApp (opsional) memakai template per kunci
(`modules/notifications/templates.ts`, dapat di-*override* per bisnis). Setiap percobaan kirim tercatat di `NotificationLog`
(`SENT`/`FAILED`/`SKIPPED`) sehingga kegagalan terlihat dan tidak menggagalkan transaksi bisnis utama.

## Tugas terjadwal

`jobs/worker.server.ts` menjadwalkan tugas di `jobs/tasks.server.ts` (expireBookings, sendReminders, reconcilePayments, retryRefunds,
subscriptions, cleanup). Tiap tugas memakai `pg_try_advisory_xact_lock`, jadi aman bila ada beberapa instance worker. Alternatif tanpa worker:
`/api/resources/cron/:task` dengan header `x-cron-secret`.

## Frontend

- Tema: token HSL di `app/styles`, ungu-gelap sebagai default, mode terang tersedia. Pilihan tema disimpan di cookie dan dibaca di loader root (kelas tema ditentukan sisi server).
- Komponen: `components/ui` (primitif gaya shadcn di atas Radix), `components/shared` (StatCard, EmptyState, FilterBar, Pagination, FormDialog, ConfirmDialog, …),
  `components/dashboard` (shell sidebar/topbar, grafik Recharts), `components/booking`, `components/calendar` (FullCalendar dimuat lazy, hanya di klien).
- State kosong memakai `EmptyState` di halaman daftar; loading memakai indikator navigasi/tombol `loading` dan `Skeleton` di beberapa komponen (kalender, slot). `ErrorBoundary` di `root.tsx` menampilkan halaman galat bermerek untuk 401/403/404/503/500. Belum setiap halaman punya skeleton sendiri.
- Zona waktu: semua waktu disimpan UTC dan ditampilkan dalam zona cabang/bisnis (Luxon).

## Keputusan desain & kompromi

| Keputusan | Alasan | Kompromi |
| --- | --- | --- |
| Modular monolith | satu deploy, transaksi ACID lintas fitur | skala horizontal lewat replika app, bukan per fitur |
| Constraint di database + lock aplikasi | benar bahkan saat kode bug/ada tulisan manual | butuh `btree_gist`; SQL di luar migrasi Prisma harus diterapkan ulang (`db:constraints`) |
| Uang sebagai `Int` Rupiah | tanpa galat pembulatan float | tidak mendukung mata uang berdesimal tanpa perubahan |
| Rate limit di memori | tanpa dependensi tambahan | per-proses; untuk multi-instance ganti dengan Redis |
| Tanpa feature-flag per paket | batas numerik cukup untuk MVP & mudah dijelaskan | semua fitur tersedia di semua paket |
| `db push` untuk dev, `migrate` untuk production | iterasi cepat | wajib membuat migrasi awal sebelum production |
