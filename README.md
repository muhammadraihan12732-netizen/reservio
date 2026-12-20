# RESERVIO — Smart Booking & Reservation Management

Platform SaaS multi-tenant untuk bisnis berbasis jadwal (salon, barbershop, klinik, studio, coworking, restoran, dan sejenisnya).
Pelanggan memesan layanan secara online, bisnis mengelola jadwal, staf, pembayaran, dan pelanggan, sedangkan pemilik platform mengelola seluruh bisnis dan langganan.

> **Status verifikasi — baca ini dulu.** Kode ini ditulis di lingkungan tanpa akses internet, sehingga `npm install`, `prisma generate`,
> `remix vite:build`, Vitest penuh, dan Playwright **belum pernah dijalankan** terhadap proyek ini. Yang benar-benar sudah dijalankan
> dan lulus ada di bagian [Yang sudah dan belum diverifikasi](#yang-sudah-dan-belum-diverifikasi). Jalankan langkah di bawah di mesin Anda
> dan perbaiki bila ada galat yang tersisa — jangan mengasumsikan build pertama akan mulus.

## Teknologi

| Lapisan | Pilihan |
| --- | --- |
| Framework | Remix v2 (Vite), React 18, TypeScript `strict` |
| UI | Tailwind CSS (token HSL, tema gelap-ungu default + terang), komponen gaya shadcn (Radix), Lucide, Recharts, FullCalendar |
| Data | PostgreSQL 16, Prisma 6 (UUID, transaksi, migrasi, seeder), constraint SQL tambahan |
| Validasi | Zod di sisi server (satu-satunya yang dipercaya) |
| Pembayaran | Midtrans Snap (+ provider **mock** khusus dev, ditolak di production) |
| Email / WhatsApp | Resend / WhatsApp Cloud API (opsional) |
| File | Disk lokal atau S3-compatible |
| Dokumen | CSV, Excel (exceljs), PDF (pdfkit), QR (qrcode) |
| Tes | Vitest (unit + integrasi), Playwright (e2e) |
| Deploy | Docker + Docker Compose (app, worker, PostgreSQL) |

## Fitur

**Situs publik** — landing page, jelajah bisnis, profil bisnis + katalog layanan, halaman pemesanan (pilih cabang/staf/tanggal/jam, kupon, ringkasan harga), checkout, hasil pembayaran + QR booking, FAQ, kontak, halaman legal.

**Dashboard pelanggan** (`/account`) — ringkasan, daftar & detail booking (batal, ubah jadwal, QR), kalender, pembayaran, invoice PDF, notifikasi, ulasan, profil & keamanan (2FA TOTP, sesi).

**Dashboard bisnis** (`/business`) — ringkasan hari ini, booking (manual, status, check-in, selesai, no-show), kalender, layanan & kategori & resource, cabang & jam operasional & hari libur, staf & undangan & role, jadwal & blok waktu, CRM (segmen, tag, catatan, blacklist), pembayaran & refund, kupon, ulasan (balas/sembunyikan/laporkan), analitik, laporan ekspor CSV/Excel/PDF, check-in QR/kode, pengaturan (profil, kebijakan pembatalan & refund bertingkat, template notifikasi, branding), langganan & invoice.

**Super admin** (`/admin`) — ringkasan platform, bisnis, pengguna, langganan & paket, transaksi global, analitik platform, moderasi ulasan, audit log, pengaturan platform (termasuk mode pemeliharaan), kesehatan sistem & daftar backup.

**Mesin booking** — pencegahan double-booking berlapis (advisory lock + validasi ulang slot di dalam transaksi + *exclusion constraint* PostgreSQL), masa tahan slot (expiry), pembayaran & webhook idempoten (tanda tangan SHA-512, cek nominal, konfirmasi status server-to-server), pembayaran terlambat otomatis di-refund, refund bertingkat, buffer antar layanan, kapasitas/resource, harga per orang.

**Keamanan** — RBAC berbasis permission di database, isolasi tenant di setiap query, hash kata sandi scrypt, sesi berbasis token ter-hash, verifikasi email, reset password, 2FA TOTP, rate limit, cek origin pada mutasi, audit log, tanpa kredensial hard-coded.

## Mulai cepat (pengembangan lokal)

Prasyarat: Node.js ≥ 20, PostgreSQL 16 (atau `docker compose up db`).

```bash
cp .env.example .env            # lalu isi SESSION_SECRET (≥ 32 karakter acak) dan DATABASE_URL
npm install                     # juga menjalankan `prisma generate`

npm run db:setup                # buat tabel + constraint anti double-booking + data inti (role, permission, paket)
npm run db:seed                 # data demo (2 bisnis, staf, pelanggan, booking, ulasan, kupon)
npm run dev                     # http://localhost:3000
```

`db:setup` memakai `prisma db push` (cepat untuk dev). **Untuk production** buat migrasi sungguhan lebih dulu — lihat
[docs/DATABASE.md](docs/DATABASE.md#migrasi-untuk-production).

### Akun demo

Semua memakai kata sandi `SEED_PASSWORD` (default `Reservio#Demo2026`; ganti lewat `.env` bila server dapat diakses publik).

| Peran | Email |
| --- | --- |
| Super Admin | `admin@reservio.test` |
| Pemilik bisnis | `owner@reservio.test` (Aurora Beauty Studio), `owner2@reservio.test` (Kings Barbershop) |
| Staf | `staff1@` … `staff3@reservio.test`, `barber1@`, `barber2@reservio.test` |
| Pelanggan | `customer1@` … `customer6@reservio.test` |

Seeder menolak berjalan di `NODE_ENV=production` (kecuali `SEED_ALLOW_PRODUCTION=true`) dan berhenti bila data demo sudah ada.
`npm run db:reset` menghapus seluruh isi database lalu mengisinya ulang — **hanya untuk dev/test**.

### Pembayaran di lokal

Dengan `PAYMENT_PROVIDER=mock` (default di `.env.example`), checkout membuka halaman simulasi `/pay/mock/:orderId` berisi tombol
*Bayar (berhasil) / Tolak / Kedaluwarsakan / Batalkan*. Jalurnya sama dengan webhook asli (tanda tangan, nominal, idempotensi).
Provider ini **ditolak saat `NODE_ENV=production`** — tidak ada cara memalsukan pembayaran di production. Untuk Midtrans asli, atur
`PAYMENT_PROVIDER=midtrans`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, dan arahkan *Payment Notification URL* di dashboard Midtrans
ke `https://domain-anda/api/webhooks/midtrans`.

### Worker (tugas terjadwal)

`npm run worker` menjalankan: kedaluwarsa booking (1 mnt), pengingat booking/pembayaran (5 mnt), rekonsiliasi pembayaran (5 mnt),
ulang refund gagal (10 mnt), perpanjangan/downgrade langganan (1 jam), pembersihan (6 jam). Di Docker Compose worker sudah berupa service
terpisah. Alternatif: panggil `POST /api/resources/cron/:task` dengan header `x-cron-secret` dari cron platform.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` / `build` / `start` | Server dev, build production, jalankan build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:setup` | `db push` + constraint + bootstrap (dev) |
| `npm run db:push` | Sinkronkan skema ke database tanpa migrasi (dev) |
| `npm run db:migrate -- --name init` | Buat migrasi (dev) — wajib sebelum production |
| `npm run db:deploy` | `migrate deploy` + constraint + bootstrap (production) |
| `npm run db:constraints` | Terapkan ulang constraint SQL (idempoten) |
| `npm run db:bootstrap` | Role, permission, paket, kategori, pengaturan platform (idempoten) |
| `npm run db:seed` / `db:reset` | Data demo / reset total (dev saja) |
| `npm test` | Unit test (tanpa database) |
| `npm run test:integration` | Tes integrasi — butuh `TEST_DATABASE_URL` |
| `npm run test:e2e` | Playwright — butuh server + database ter-seed |

## Dokumentasi

- [docs/INSTALLATION.md](docs/INSTALLATION.md) — instalasi, variabel lingkungan, pemecahan masalah
- [docs/DATABASE.md](docs/DATABASE.md) — skema, constraint, migrasi, seed, backup/restore
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — arsitektur, mesin booking, pembayaran, RBAC, keputusan desain
- [docs/API.md](docs/API.md) — endpoint HTTP (resource route & webhook)
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — panduan pelanggan, bisnis, dan super admin
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Docker, production checklist, backup, observabilitas

## Struktur

```
reservio/
├── app/
│   ├── components/{ui,dashboard,booking,calendar,forms,shared}
│   ├── routes/{_public,_auth,_customer,_business,_admin,booking.$slug,api.webhooks,api.resources}
│   ├── modules/      logika domain per fitur (*.server.ts, *.schema.ts, aturan murni)
│   ├── services/     integrasi eksternal (pembayaran, email, WhatsApp, storage, QR, dokumen)
│   ├── jobs/         tugas terjadwal + worker
│   ├── lib/          infrastruktur (db, auth, env, rate-limit, utils, validasi)
│   ├── hooks/ types/ styles/ root.tsx
├── prisma/{schema.prisma, migrations/, seed.ts, sql/booking_constraints.sql}
├── scripts/          bootstrap + entrypoint Docker
├── tests/{unit,integration,e2e}
├── docs/ public/ Dockerfile docker-compose.yml .env.example
```

## Yang sudah dan belum diverifikasi

Dijalankan **benar-benar** di lingkungan pengembangan (tanpa internet):

- 53 unit test logika murni (aturan booking/refund/harga, interval waktu, kripto/TOTP/scrypt, pemilihan IP klien) — lulus lewat runner Vitest-kompatibel sederhana (bukan Vitest asli).
- Constraint PostgreSQL (`prisma/sql/booking_constraints.sql`) diterapkan pada PostgreSQL 16 terhadap tabel yang dibentuk dari
  `schema.prisma`; uji 6 insert paralel ke slot yang sama → 1 berhasil, 5 ditolak oleh database.
- 23 query SQL mentah dijalankan tanpa galat sintaks/semantik di PostgreSQL 16.
- Pemeriksaan statis: tidak ada galat sintaks TypeScript; semua impor/ekspor antar-file ter-resolve; rute di `routes.config.ts` semuanya ada.

**Belum** dijalankan (tidak ada paket npm): `npm install`, `prisma generate`/`migrate`, `remix vite:build`, `tsc` penuh dengan tipe Prisma/Remix,
seeder, rute saat runtime di browser, tes `payment-provider`/`time`/`validation` (butuh zod/luxon), tes integrasi, dan tes Playwright.
Tes integrasi & e2e **sudah ditulis** tetapi belum pernah dieksekusi — anggap sebagai titik awal, bukan bukti kebenaran.

## Keterbatasan yang diketahui

- Batas paket yang ditegakkan hanya yang numerik (cabang, staf, layanan, resource, booking/bulan). Tidak ada pembatasan fitur per paket
  (kupon, ekspor, analitik tersedia di semua paket).
- Upgrade paket tidak menghitung prorata; pembayaran upgrade dihitung penuh untuk periode baru.
- Rate limit disimpan di memori proses (cukup untuk satu instance; untuk banyak instance pakai penyimpanan bersama seperti Redis).
- Tidak ada integrasi kalender eksternal (Google/Outlook) dan tidak ada aplikasi mobile.
- Staf tanpa jadwal pribadi mengikuti jam operasional cabang.
