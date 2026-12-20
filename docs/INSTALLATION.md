# Instalasi

Panduan ini untuk menjalankan Reservio di komputer Anda (pengembangan). Untuk server, lihat [DEPLOYMENT.md](DEPLOYMENT.md).

> Proyek ini **belum pernah di-build** di lingkungan tempat ia ditulis (tanpa akses internet). Langkah 2–4 adalah build pertama yang sesungguhnya;
> bila ada galat tipe/impor, perbaiki dulu sebelum lanjut. Lihat [Pemecahan masalah](#pemecahan-masalah).

## 1. Prasyarat

| Kebutuhan | Versi | Catatan |
| --- | --- | --- |
| Node.js | ≥ 20 (disarankan 22) | `node -v` |
| npm | ≥ 10 | bawaan Node |
| PostgreSQL | 16 (≥ 14 seharusnya bisa) | butuh ekstensi `btree_gist` (bawaan paket `postgresql-contrib`; sudah ada di image resmi) |
| Docker | opsional | untuk menjalankan PostgreSQL tanpa memasang lokal |

PostgreSQL cepat lewat Docker:

```bash
docker compose up -d db          # service "db" dari docker-compose.yml, user/password/db: reservio
```

Atau lokal: `createuser -P reservio && createdb -O reservio reservio`, lalu beri hak membuat ekstensi
(`ALTER USER reservio SUPERUSER;` untuk dev — constraint anti double-booking memerlukan `CREATE EXTENSION btree_gist`).

## 2. Konfigurasi

```bash
cp .env.example .env
```

Minimal yang harus diisi:

```env
DATABASE_URL=postgresql://reservio:reservio@localhost:5432/reservio?schema=public
SESSION_SECRET=<hasil: openssl rand -base64 48>
```

### Variabel lingkungan

Semuanya divalidasi saat aplikasi start (`app/lib/env.server.ts`); nilai tidak valid membuat aplikasi berhenti dengan pesan jelas.

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development` / `test` / `production` |
| `APP_URL` | `http://localhost:3000` | URL publik; dipakai di tautan email, redirect pembayaran, QR |
| `DATABASE_URL` | — (wajib) | koneksi PostgreSQL |
| `SESSION_SECRET` | — (wajib, ≥ 32 karakter) | penandatangan cookie; di production tidak boleh berawalan `dev-only` |
| `TRUSTED_PROXY_COUNT` | `1` | jumlah reverse proxy tepercaya di depan app (membaca IP klien dari `X-Forwarded-For` untuk rate limit); `0` = tanpa proxy |
| `CRON_SECRET` | kosong | header `x-cron-secret` untuk `/api/resources/cron/:task`; kosong = endpoint cron mati |
| `PAYMENT_PROVIDER` | `mock` | `mock` (dev saja) atau `midtrans`. **`mock` ditolak di production** |
| `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY` | kosong | wajib bila `midtrans` |
| `MIDTRANS_IS_PRODUCTION` | `false` | `true` memakai endpoint produksi Midtrans |
| `RESEND_API_KEY`, `EMAIL_FROM` | kosong | tanpa API key email **tidak terkirim** — dicatat berstatus `SKIPPED` di log notifikasi (dan satu baris log di konsol saat dev) |
| `WHATSAPP_ENABLED`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | `false` | WhatsApp Cloud API, opsional |
| `STORAGE_DRIVER` | `local` | `local` atau `s3` |
| `LOCAL_UPLOAD_DIR` | `./public/uploads` | dilayani lewat route `/uploads/*` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL` | — | untuk `s3` (R2/MinIO/AWS) |
| `BACKUP_DIR` | `./backups` | folder yang dibaca halaman *Admin → Kesehatan* untuk menampilkan backup |
| `SEED_PASSWORD` | `Reservio#Demo2026` | kata sandi akun demo (dibaca `db:seed`, bukan oleh aplikasi) |
| `SEED_ALLOW_PRODUCTION` | kosong | izinkan seeder di production (tidak disarankan) |
| `TEST_DATABASE_URL` | kosong | database khusus tes integrasi |

## 3. Pasang dependensi & siapkan database

```bash
npm install            # menjalankan `prisma generate` lewat postinstall
npm run db:setup       # tabel + constraint anti double-booking + data inti
npm run db:seed        # data demo (opsional, hanya dev)
```

`db:setup` = `prisma db push` → `db:constraints` → `db:bootstrap`. Penjelasan tiap langkah ada di [DATABASE.md](DATABASE.md).

## 4. Jalankan

```bash
npm run dev            # http://localhost:3000
npm run worker         # (terminal lain) kedaluwarsa booking, pengingat, langganan, dst.
```

Tanpa worker, booking `PENDING` yang kedaluwarsa tetap dilepas saat ada pemesanan baru untuk slot yang sama, tetapi pengingat dan
perpanjangan langganan tidak berjalan.

Masuk dengan akun demo (lihat [README](../README.md#akun-demo)). Uji alur berbayar: buka salah satu layanan berbayar penuh/deposit
→ *Lanjut ke pembayaran* → di halaman simulasi pilih **Bayar (berhasil)**.

## 5. Tes

```bash
npm run typecheck                 # tsc --noEmit
npm test                          # unit test (tanpa database)
```

Tes integrasi memakai database **terpisah** yang namanya wajib mengandung `test` (tabelnya di-`TRUNCATE` setiap kali jalan; helper menolak
database lain):

```bash
createdb reservio_test
export TEST_DATABASE_URL="postgresql://reservio:reservio@localhost:5432/reservio_test?schema=public"
DATABASE_URL=$TEST_DATABASE_URL npm run db:setup
DATABASE_URL=$TEST_DATABASE_URL npm run test:integration
```

Tes e2e (Playwright) membutuhkan server berjalan dengan database **ter-seed** dan `PAYMENT_PROVIDER=mock`:

```bash
npx playwright install chromium   # sekali saja
npm run db:reset                  # hanya di database dev/test!
npm run test:e2e                  # menyalakan `npm run dev` otomatis; atau set E2E_BASE_URL
```

Bila Anda mengganti `SEED_PASSWORD`, ekspor nilai yang sama saat menjalankan Playwright.

## Pemecahan masalah

| Gejala | Penyebab & solusi |
| --- | --- |
| `Konfigurasi environment tidak valid → SESSION_SECRET: ...` | isi `SESSION_SECRET` ≥ 32 karakter di `.env` |
| `type "btree_gist" ... permission denied` saat `db:constraints` | role DB perlu hak membuat ekstensi; jalankan sekali sebagai superuser: `CREATE EXTENSION btree_gist;` |
| `P1001: Can't reach database server` | PostgreSQL belum jalan / `DATABASE_URL` salah (host `db` hanya berlaku di dalam Docker Compose) |
| Galat TypeScript terkait `@prisma/client` | jalankan `npm run db:generate` |
| `Server-only module referenced by client` | file `*.server.ts` diimpor dari kode yang dijalankan di browser; pindahkan pemakaiannya ke `loader`/`action` |
| Booking berbayar tidak terkonfirmasi di lokal | pastikan `PAYMENT_PROVIDER=mock` dan Anda menekan *Bayar (berhasil)* di halaman `/pay/mock/...` |
| Gambar unggahan tidak tampil | pastikan `LOCAL_UPLOAD_DIR` dapat ditulis; di Docker folder itu adalah volume `uploads` |
| Seeder berhenti "data demo sudah ada" | gunakan `npm run db:reset` (menghapus semua data) |
