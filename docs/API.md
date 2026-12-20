# API

Reservio **bukan** REST API publik berversi. Aplikasi ini adalah Remix full-stack: halaman berinteraksi lewat `loader` (GET) dan
`action` (POST) milik tiap rute, dan itu bukan kontrak yang stabil untuk pihak ketiga. Yang didokumentasikan di sini adalah **resource route**
(endpoint JSON/berkas) dan **webhook**, yaitu permukaan HTTP yang sengaja dibuat untuk dipakai klien atau sistem luar.

- Semua jalur didefinisikan di `routes.config.ts`.
- Mutasi (`POST`) dari browser wajib berasal dari origin yang sama (`Origin`/`Referer` dicek) dan membawa cookie sesi.
- Respons mutasi berbentuk `{ "ok": true, "message"?: string }` atau `{ "ok": false, "error": string, "fieldErrors"?: { [field]: string } }`
  (status 400 bila `ok:false`, 500 untuk galat tak terduga tanpa detail internal).
- Galat otorisasi: `401` (belum masuk), `403` (izin kurang), `404` (tidak ada **atau milik tenant lain** — sengaja tidak dibedakan), `429` (rate limit).
- Waktu pada JSON memakai ISO-8601 UTC.

## Ringkasan

| Metode & jalur | Auth | Fungsi |
| --- | --- | --- |
| `GET /api/health` | publik | cek hidup + koneksi database |
| `GET /api/resources/availability` | publik (rate limit) | slot tersedia untuk layanan/tanggal |
| `GET /api/resources/calendar-events` | sesi | event kalender (bisnis atau pelanggan) |
| `GET /api/resources/export` | sesi bisnis + `report:export` | ekspor laporan CSV/XLSX/PDF |
| `GET /api/resources/invoice/:id` | sesi (pemilik invoice) | invoice PDF |
| `GET /api/resources/qr/:token` | publik (token acak) | gambar QR PNG verifikasi booking |
| `GET/POST /api/resources/notifications` | sesi | daftar & tandai-baca notifikasi |
| `POST /api/resources/upload` | sesi (+ izin) | unggah gambar |
| `POST /api/resources/theme` | publik | simpan preferensi tema (cookie) |
| `GET/POST /api/resources/cron/:task` | header `x-cron-secret` | picu tugas terjadwal |
| `POST /api/webhooks/midtrans` | tanda tangan Midtrans | notifikasi pembayaran |
| `GET /uploads/*` | publik | gambar unggahan lokal (`STORAGE_DRIVER=local`) |

## `GET /api/health`

`200 {"status":"ok"}` bila query ke database berhasil, selain itu `503 {"status":"error"}`. Dipakai oleh healthcheck Docker/load balancer.

## `GET /api/resources/availability`

Slot dihitung server dari jam cabang, jadwal staf, libur, booking aktif, buffer, kapasitas, dan lead time. **Hanya tampilan**: validasi final
terjadi saat booking dibuat, jadi slot yang tampil bisa saja sudah diambil orang lain saat Anda mengirim.

| Parameter | Wajib | Keterangan |
| --- | --- | --- |
| `businessId`, `branchId`, `serviceId` | ya | UUID |
| `date` | ya | `YYYY-MM-DD` (zona waktu cabang) |
| `staffId` | tidak | UUID; kosong = "siapa saja" (sistem memilih staf) |
| `partySize` | tidak | 1–100, default 1 |

```json
{
  "slots": [
    { "startsAt": "2026-12-01T03:00:00.000Z", "endsAt": "2026-12-01T04:00:00.000Z", "staffId": null, "staffName": null, "resourceId": null, "spotsLeft": 1 }
  ],
  "reason": null,
  "timezone": "Asia/Jakarta",
  "service": { "…": "…" }
}
```

`reason` terisi (mis. libur/tutup) bila tidak ada slot. Batas: 90 permintaan/menit/IP → `429` dengan header `Retry-After`. `400` untuk parameter tidak valid.
Untuk "siapa saja" (`staffId` kosong) `staffId`/`staffName` pada slot sengaja `null`; sistem memilih staf saat booking dibuat. Bentuk objek ditentukan `toSlotDTO` di `app/modules/availability/availability.server.ts`.

## `GET /api/resources/calendar-events`

Parameter: `scope=business|customer`, `from`, `to` (ISO date-time; rentang maksimal 70 hari), opsional `branchId`, `staffId` (khusus `business`).
`scope=customer` hanya mengembalikan booking milik pengguna. `scope=business` membutuhkan izin `schedule:read` dan membatasi staf tanpa `booking:manage`
ke booking miliknya. Respons: array event FullCalendar (`id`, `title`, `start`, `end`, `color`, `extendedProps`).

## `GET /api/resources/export`

| Parameter | Nilai |
| --- | --- |
| `type` | `bookings` · `payments` · `customers` · `revenue` · `services` · `staff` |
| `format` | `csv` · `xlsx` · `pdf` |
| `preset` / `from`,`to` | `7d` `30d` `90d` `365d` atau tanggal `YYYY-MM-DD` |

Mengembalikan berkas (`Content-Disposition: attachment`). Batas 20 ekspor/menit/pengguna. Data selalu dibatasi pada bisnis aktif pengguna.

## `GET /api/resources/invoice/:id`

PDF invoice (`inline`). Hanya pelanggan pemilik invoice, atau anggota bisnis penerbit dengan izin `payment:read` / `subscription:manage`, yang dapat mengunduh; selain itu `404`.

## `GET /api/resources/qr/:token`

PNG QR yang berisi URL verifikasi booking. `token` adalah `qrToken` acak milik booking (16–64 karakter `[A-Za-z0-9_-]`); tidak memuat data pribadi.
Check-in memakai kode/QR ini di `/business/checkin`.

## `POST /api/resources/upload`

`multipart/form-data`: `kind` ∈ `business-logo` · `business-cover` · `service` · `avatar`, `file` (PNG/JPG/WebP, maks. 5 MB), dan `targetId` (UUID layanan, untuk `kind=service`).
Tipe file ditentukan dari **magic bytes**, bukan nama/MIME dari klien. Folder tujuan ditentukan server (`businesses/<id>/…`, `users/<id>`).
Izin: `avatar` → sesi; `service` → `service:manage`; lainnya → `business:update`. Batas 20/jam (avatar) atau 60/jam (bisnis) per pengguna.

## `GET /api/resources/cron/:task` · `POST …`

Header `x-cron-secret: $CRON_SECRET` (wajib; bila `CRON_SECRET` kosong endpoint selalu `401`).
`:task` ∈ `expireBookings` · `sendReminders` · `reconcilePayments` · `retryRefunds` · `subscriptions` · `cleanup`.
Respons: `{ name, ok, ms, result }`. Tidak perlu bila `npm run worker` berjalan.

## `POST /api/webhooks/midtrans`

Dipanggil Midtrans dengan JSON notifikasi. Alurnya (lihat [ARCHITECTURE](ARCHITECTURE.md#pembayaran)):

| Kondisi | Respons |
| --- | --- |
| Metode bukan POST | `405` |
| Provider tidak aktif / JSON rusak | `503` / `400` |
| Tanda tangan SHA-512 tidak cocok | `401` (tidak mengubah data) |
| Nominal tidak cocok dengan catatan | `400` |
| Event yang sama sudah pernah diproses | `200` (diabaikan, tidak ada efek ganda) |
| Berhasil | `200` |
| Galat server | `500` — Midtrans akan mengirim ulang, aman karena idempoten |

Atur *Payment Notification URL* di dashboard Midtrans ke `https://<domain>/api/webhooks/midtrans`. Dengan `PAYMENT_PROVIDER=mock` tidak ada webhook eksternal:
halaman `/pay/mock/:orderId` memicu jalur pemrosesan yang sama (hanya dev).

## `GET /uploads/*`

Menyajikan gambar dari `LOCAL_UPLOAD_DIR` (hanya `.png`/`.jpg`/`.webp`, dilindungi dari path traversal, `Cache-Control: immutable`).
Tidak dipakai bila `STORAGE_DRIVER=s3` (URL gambar langsung ke bucket/CDN).

## Rate limit

Dihitung per proses di memori (`app/lib/rate-limit.server.ts`): login (per IP dan per akun), registrasi, lupa kata sandi, ketersediaan slot, ekspor, unggah, formulir kontak, dan verifikasi tiket/booking publik.
Bila menjalankan banyak instance, batas efektif dikalikan jumlah instance — ganti penyimpanannya dengan Redis untuk batas global.
