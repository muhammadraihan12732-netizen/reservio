# Deployment

> Konfigurasi Docker di sini **belum pernah dibangun/dijalankan** (lingkungan pengembangan tanpa Docker dan internet). Perlakukan sebagai titik awal yang sudah
> dipikirkan, lalu uji di staging sebelum production. Bagian [Daftar periksa sebelum go-live](#daftar-periksa-sebelum-go-live) adalah yang paling penting.

## Komponen

| Service | Peran | Catatan |
| --- | --- | --- |
| `app` | Remix (`remix-serve`) pada port 3000 | menjalankan migrasi/constraint/bootstrap saat start (`scripts/docker-entrypoint.sh`) |
| `worker` | `npm run worker` | kedaluwarsa booking, pengingat, rekonsiliasi pembayaran, refund ulang, langganan, pembersihan |
| `db` | PostgreSQL 16 | volume `pgdata` |
| `backup` | `pg_dump` harian ke `./backups` | simpan 7 harian / 4 mingguan / 6 bulanan |
| (Anda) | reverse proxy + TLS | **wajib** di production, tidak disertakan |

Hanya **satu** instance `worker` yang perlu berjalan; menjalankan lebih dari satu aman (tugas memakai advisory lock) tetapi tidak berguna.

## Menjalankan dengan Docker Compose

1. **Buat migrasi awal** (sekali, di mesin dev dengan database kosong) dan commit foldernya:

   ```bash
   npm run db:migrate -- --name init
   git add prisma/migrations && git commit -m "migrasi awal"
   ```

   Tanpa langkah ini entrypoint jatuh ke `prisma db push` dan mencetak peringatan — baik untuk uji coba, **tidak** untuk production (perubahan skema berikutnya tidak terlacak).

2. Buat `.env` di samping `docker-compose.yml`:

   ```env
   APP_URL=https://reservasi.contoh.com
   SESSION_SECRET=<openssl rand -base64 48>
   POSTGRES_PASSWORD=<kata sandi kuat>
   CRON_SECRET=<openssl rand -hex 24>
   PAYMENT_PROVIDER=midtrans
   MIDTRANS_SERVER_KEY=...
   MIDTRANS_CLIENT_KEY=...
   MIDTRANS_IS_PRODUCTION=true
   RESEND_API_KEY=...
   EMAIL_FROM=Reservio <no-reply@contoh.com>
   TRUSTED_PROXY_COUNT=1
   ```

   `SESSION_SECRET` wajib (compose menolak start tanpanya). Dengan `NODE_ENV=production` (diset oleh compose), aplikasi **menolak start** bila
   `PAYMENT_PROVIDER=mock`, bila `midtrans` tanpa `MIDTRANS_SERVER_KEY`, atau bila `SESSION_SECRET` berawalan `dev-only`.

3. Bangun & jalankan:

   ```bash
   docker compose build
   docker compose up -d
   docker compose logs -f app        # tunggu "[reservio] bootstrap data inti ..." lalu server siap
   curl -fsS http://localhost:3000/api/health
   ```

4. Buat Super Admin: daftar lewat UI, lalu naikkan perannya (lihat [DATABASE.md](DATABASE.md#bootstrap-npm-run-dbbootstrap)):

   ```bash
   docker compose exec db psql -U reservio -d reservio -c \
     "UPDATE users SET \"globalRoleId\" = (SELECT id FROM roles WHERE key='SUPER_ADMIN') WHERE email='anda@contoh.com';"
   ```

   Jangan menjalankan seeder demo di production (ia menolak, dan data demo berkata sandi publik).

> **Mencoba lokal lewat Docker tanpa Midtrans?** Compose memakai `NODE_ENV=production`, sehingga mock ditolak. Untuk uji lokal gunakan
> `npm run dev` (lihat [INSTALLATION.md](INSTALLATION.md)), atau isi kunci **sandbox** Midtrans dengan `MIDTRANS_IS_PRODUCTION=false`.
> Cookie sesi bertanda `Secure` di production: di `http://localhost` Chrome/Firefox tetap menerimanya, Safari dan akses lewat IP LAN tidak — pakai HTTPS.

## Reverse proxy & TLS

Aplikasi harus berada di belakang proxy yang mengakhiri TLS dan **menimpa/menambahkan** `X-Forwarded-For`. Contoh Caddy (TLS otomatis):

```
reservasi.contoh.com {
  encode zstd gzip
  reverse_proxy app:3000
}
```

Contoh nginx (potongan):

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;   # menambah; app membaca entri paling kanan
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 6m;                                       # unggah gambar maks 5 MB
}
```

`TRUSTED_PROXY_COUNT` = jumlah proxy tepercaya di depan app (CDN + nginx = 2). Nilai salah berakibat rate limit per-IP keliru
(terlalu kecil → semua klien terlihat sebagai IP proxy; terlalu besar → klien bisa memalsukan IP). Jangan buka port 3000 langsung ke internet;
batasi lewat firewall atau ganti `ports` compose menjadi `127.0.0.1:3000:3000`.

## Webhook & penjadwalan

- Midtrans → *Settings → Configuration → Payment Notification URL*: `https://reservasi.contoh.com/api/webhooks/midtrans`.
  Pastikan proxy tidak memblokir `POST` dari IP Midtrans dan tidak menaruh basic-auth/CAPTCHA di jalur `/api/webhooks/*`.
- Mode pemeliharaan (Admin → Konfigurasi) **tidak** memblokir `/api/*`, sehingga webhook tetap diterima saat pemeliharaan.
- Worker sudah ada di compose. Bila platform Anda tidak bisa menjalankan proses terpisah, matikan service `worker` dan panggil dari cron platform:

  ```bash
  curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://reservasi.contoh.com/api/resources/cron/expireBookings
  ```

  Jadwal yang disarankan: `expireBookings` tiap menit, `sendReminders` & `reconcilePayments` tiap 5 menit, `retryRefunds` tiap 10 menit,
  `subscriptions` tiap jam, `cleanup` tiap 6 jam.

## Penyimpanan unggahan

- `STORAGE_DRIVER=local` (default): file disimpan di volume `uploads` (`/app/public/uploads`) dan dilayani route `/uploads/*`. Cukup untuk satu server;
  **cadangkan volume ini** (tidak ikut `pg_dump`).
- `STORAGE_DRIVER=s3`: isi `S3_*` (R2/MinIO/AWS). `S3_PUBLIC_URL` adalah basis URL publik gambar (bucket publik atau CDN). Disarankan bila app > 1 instance.

## Backup & pemulihan

Service `backup` menulis ke `./backups/{daily,weekly,monthly,last}`. Tambahan yang disarankan: salin folder itu ke penyimpanan lain (S3/rsync) —
backup di disk yang sama dengan database bukan perlindungan terhadap kegagalan disk. Prosedur restore ada di [DATABASE.md](DATABASE.md#backup--restore).
**Latih restore** di server staging minimal sekali sebelum go-live.

## Pembaruan versi

```bash
git pull
docker compose build
docker compose up -d app          # entrypoint: migrate deploy → constraint → bootstrap
docker compose up -d worker
```

Perubahan skema selalu lewat migrasi yang sudah di-commit. Ambil backup sebelum menerapkan migrasi yang menghapus/mengubah kolom.
Rollback kode aman selama migrasi tersebut bersifat aditif; untuk migrasi destruktif, rollback = restore backup.

## Skala & batasan

- `app` stateless kecuali rate limit di memori dan (bila `local`) folder unggahan. Untuk > 1 instance: pakai `STORAGE_DRIVER=s3`, dan sadari
  bahwa batas rate limit berlaku per instance (ganti ke Redis bila perlu batas global).
- Koneksi database: tiap instance memakai pool Prisma bawaan (≈ 2×CPU+1). Atur `?connection_limit=` di `DATABASE_URL` agar total koneksi < `max_connections` PostgreSQL.
- Pemesanan di hari yang sama pada satu bisnis diserialkan oleh advisory lock — nyaman untuk ratusan pemesanan/menit per bisnis, dan bisnis berbeda tidak saling menunggu.
  Ini **belum** diuji beban; ukur sendiri sebelum mengklaim kapasitas.

## Daftar periksa sebelum go-live

**Konfigurasi**
- [ ] `NODE_ENV=production`, `APP_URL` memakai `https://` dan sama persis dengan domain publik
- [ ] `SESSION_SECRET` acak ≥ 32 karakter (jangan dipakai ulang antar lingkungan); `POSTGRES_PASSWORD` kuat
- [ ] `PAYMENT_PROVIDER=midtrans` dengan kunci **produksi** dan `MIDTRANS_IS_PRODUCTION=true`; URL notifikasi terpasang; satu pembayaran uji kecil berhasil end-to-end (termasuk refund)
- [ ] Email: domain `EMAIL_FROM` terverifikasi di Resend (SPF/DKIM); uji kirim verifikasi email & reset password
- [ ] `CRON_SECRET` diisi bila memakai cron eksternal; `TRUSTED_PROXY_COUNT` sesuai topologi
- [ ] Data demo **tidak** dimuat; akun super admin memakai kata sandi kuat + 2FA

**Keamanan**
- [ ] Hanya 80/443 terbuka ke publik; port 3000 dan 5432 tidak
- [ ] HSTS dan header keamanan di proxy; sertifikat TLS memperbarui diri
- [ ] Backup berjalan, tersimpan di luar server, dan **restore sudah diuji**
- [ ] Pembaruan keamanan OS/image terjadwal; `npm audit` ditinjau sebelum rilis

**Operasional**
- [ ] Healthcheck `/api/health` dipantau (uptime monitor) dan ada peringatan bila gagal
- [ ] Log kontainer dikumpulkan/diputar (`docker compose logs`, atau driver log Docker/Loki)
- [ ] Tinjau *Admin → Kesehatan Sistem* dan *Audit Log* setelah rilis; pastikan backup terbaru tampil
- [ ] Halaman legal (`/legal/terms`, `/legal/privacy`) disesuaikan dengan bisnis Anda — teks bawaan hanyalah templat, **bukan nasihat hukum**
- [ ] Jalankan `npm run typecheck`, `npm test`, `npm run test:integration`, dan `npm run test:e2e` di staging dan **hasilnya hijau** — paket ini belum pernah menjalankannya penuh
