# Database

PostgreSQL 16 + Prisma 6. Semua primary key `UUID`; uang disimpan sebagai **`Int` Rupiah** (tanpa desimal, tanpa float).
Kolom `DateTime` Prisma bertipe `timestamp(3)` **tanpa zona waktu** dan selalu berisi **UTC**; konversi ke zona bisnis dilakukan di
aplikasi (Luxon) atau di SQL dengan pola `("kolom" AT TIME ZONE 'UTC') AT TIME ZONE <zona>`.

Skema lengkap: [`prisma/schema.prisma`](../prisma/schema.prisma) (42 model, 22 enum).

## Peta model

| Domain | Model |
| --- | --- |
| Identitas & akses | `User`, `UserProfile`, `Session`, `VerificationToken`, `Role`, `Permission`, `RolePermission`, `UserBusinessMembership`, `StaffInvitation` |
| Bisnis | `BusinessCategory`, `Business`, `BusinessSetting`, `BusinessBranch`, `BusinessHour`, `BlockedSlot` (libur/blok waktu) |
| Katalog | `ServiceCategory`, `Service`, `ServiceBranch`, `Resource` |
| Staf | `StaffProfile`, `StaffService`, `StaffSchedule` |
| CRM | `Customer`, `CustomerNote` |
| Booking | `Booking`, `BookingItem`, `BookingResource`, `BookingStatusHistory` |
| Uang | `Payment`, `PaymentTransaction` (log webhook), `Refund`, `Invoice`, `Coupon`, `CouponRedemption` |
| Interaksi | `Review`, `Notification`, `NotificationTemplate`, `NotificationLog` |
| SaaS | `SubscriptionPlan`, `Subscription`, `PlatformSetting`, `AuditLog` |

Prinsip desain:

- **Tenant**: hampir semua tabel bisnis memuat `businessId`; setiap query modul memfilter berdasarkan `businessId` dari sesi,
  tidak pernah dari input form.
- **Hapus lunak** (`deletedAt`) untuk entitas yang direferensikan histori (bisnis, layanan, staf, pelanggan). Booking tidak pernah dihapus,
  hanya berpindah status.
- **Snapshot**: `BookingItem` menyalin nama/harga/durasi layanan saat dipesan, sehingga mengubah layanan tidak mengubah riwayat.
- **Idempotensi**: `Payment.idempotencyKey` & `providerOrderId` unik; `PaymentTransaction.eventKey` (`orderId:transactionId:status`)
  mencegah webhook yang sama diproses dua kali.

## Constraint tambahan (SQL)

Hal yang tidak bisa dinyatakan di Prisma ada di [`prisma/sql/booking_constraints.sql`](../prisma/sql/booking_constraints.sql),
diterapkan dengan `npm run db:constraints` dan **idempoten** (aman dijalankan berulang):

| Constraint | Fungsi |
| --- | --- |
| `bookings_no_staff_overlap` | `EXCLUDE USING gist` — satu staf tidak boleh punya dua booking aktif (`PENDING`/`CONFIRMED`/`CHECKED_IN`, `exclusive = true`) yang rentang `[startsAt, blockEndsAt)` tumpang tindih. Memakai `tsrange` karena kolom bertipe `timestamp(3)`. Butuh ekstensi `btree_gist` |
| `bookings_time_order` | `endsAt > startsAt` dan `blockEndsAt >= endsAt` |
| `bookings_amounts_nonnegative` | semua nominal booking ≥ 0 |
| `payments_amount_positive` | nominal pembayaran > 0 |
| `reviews_rating_range` | rating 1–5 |
| `services_price_nonnegative` | harga ≥ 0, harga diskon ≤ harga, durasi > 0 |

Ini adalah **lapisan terakhir** anti double-booking. Lapisan di atasnya (advisory lock per staf + hitung ulang slot di dalam transaksi)
membuat pengguna biasanya mendapat pesan "slot sudah terisi" yang rapi; constraint ini menjamin integritas bahkan bila ada bug di aplikasi.
Pelanggaran constraint ditangkap dan diubah menjadi `SlotTakenError`.

Catatan: booking `PENDING` yang sudah lewat `expiresAt` tetap memegang slot di mata constraint sampai ditandai `EXPIRED`. Itu sebabnya
pembuatan/penjadwalan ulang booking menyapu booking kedaluwarsa yang beririsan lebih dulu, dan worker menjalankan `expireBookings` tiap menit.

## Menyiapkan database

### Pengembangan cepat

```bash
npm run db:setup      # prisma db push  →  db:constraints  →  db:bootstrap
npm run db:seed       # data demo
npm run db:reset      # HAPUS SEMUA + buat ulang + seed  (dev/test saja)
```

### Migrasi untuk production

Folder `prisma/migrations/` sengaja **kosong** di paket ini: migrasi dibuat oleh Prisma dari `schema.prisma` pada mesin Anda
(saya tidak dapat menjalankan Prisma di lingkungan tanpa internet, dan migrasi tulisan tangan berisiko menyimpang dari skema).
Sebelum deploy pertama:

```bash
# 1. buat migrasi awal pada database dev kosong
npm run db:migrate -- --name init
# 2. periksa SQL di prisma/migrations/<timestamp>_init/migration.sql, lalu commit foldernya
# 3. di server:
npm run db:deploy     # prisma migrate deploy  →  db:constraints  →  db:bootstrap
```

Urutan **wajib**: migrasi → constraint → bootstrap. Setiap perubahan skema berikutnya: `npm run db:migrate -- --name <perubahan>`,
commit, lalu `npm run db:deploy` di server. Constraint SQL tidak termasuk migrasi Prisma sehingga harus diterapkan ulang oleh `db:deploy`
(aman karena idempoten). Entrypoint Docker melakukannya otomatis; bila `prisma/migrations` kosong ia jatuh ke `db push` dan mencetak peringatan —
jangan andalkan itu di production.

### Bootstrap (`npm run db:bootstrap`)

Idempoten; membuat/menyegarkan: katalog `Permission` & `Role` beserta pemetaannya (sumber kebenaran:
`app/lib/constants/permissions.ts`), paket FREE/PRO/ENTERPRISE (`app/modules/subscriptions/plans.ts`), kategori bisnis, dan `PlatformSetting`. Template notifikasi bawaan ada di kode
(`app/modules/notifications/templates.ts`); tabel `NotificationTemplate` hanya menyimpan *override* per bisnis (`businessId` terisi) atau global (`businessId` null). Wajib dijalankan sebelum pengguna pertama mendaftar. Akun Super Admin **tidak** dibuat oleh bootstrap — di production buat
lewat pendaftaran biasa lalu naikkan perannya langsung di database:

```sql
UPDATE "users" SET "globalRoleId" = (SELECT id FROM "roles" WHERE key = 'SUPER_ADMIN')
WHERE email = 'anda@domain.com';
```

(Nama tabel mengikuti `@@map` di `schema.prisma`; periksa dengan `\dt` bila ragu.)

### Seeder (`prisma/seed.ts`)

Data demo: 1 Super Admin, 2 pemilik, 5 staf/barber, 6 pelanggan, 2 bisnis (**Aurora Beauty Studio** salon, **Kings Barbershop**) dengan layanan,
jadwal, hari libur, resource, booking berbagai status, pembayaran (provider `MANUAL`, `providerOrderId` berawalan `SEED-`), ulasan (satu
berstatus *dilaporkan*), kupon `WELCOME10`, `HEMAT25K`, `RAMADAN`, dan notifikasi. Kata sandi akun dari `SEED_PASSWORD`.

Pengaman: menolak jalan di `NODE_ENV=production` (kecuali `SEED_ALLOW_PRODUCTION=true`) dan berhenti bila `admin@reservio.test` sudah ada.

## Backup & restore

Compose menyertakan service `backup` (`prodrigestivill/postgres-backup-local`) yang menjalankan `pg_dump` harian ke `./backups`
(simpan 7 harian / 4 mingguan / 6 bulanan). Halaman *Admin → Kesehatan* menampilkan berkas `.sql/.gz/.dump` di `BACKUP_DIR`
(hanya membaca; aplikasi tidak membuat atau memulihkan backup sendiri).

Backup manual:

```bash
pg_dump -Fc --no-owner "$DATABASE_URL" -f backups/reservio-$(date +%F).dump
```

Restore ke database **kosong** (hentikan app & worker dulu):

```bash
# format custom (.dump)
pg_restore --no-owner --clean --if-exists -d "$DATABASE_URL" backups/reservio-2026-11-27.dump
# hasil service backup (.sql.gz)
gunzip -c backups/daily/reservio-20261127-000000.sql.gz | psql "$DATABASE_URL"
```

Untuk S3, unggahan gambar **tidak** ikut `pg_dump`; cadangkan bucket secara terpisah (untuk `local`: volume `uploads`).
Uji pemulihan secara berkala — backup yang belum pernah di-restore belum bisa dianggap backup.

## Query mentah

Ada beberapa query SQL mentah (analitik, ketersediaan, advisory lock). Semuanya memakai parameter terikat (`Prisma.sql` / tagged template),
tidak pernah menggabungkan string dari input pengguna, dan menerapkan aturan zona waktu di atas.
