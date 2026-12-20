# Panduan Pengguna

Panduan ini mengikuti menu yang ada di aplikasi. Akun demo ada di [README](../README.md#akun-demo).
Tema gelap-ungu adalah bawaan; tombol matahari/bulan di bilah atas mengganti ke tema terang dan pilihan Anda diingat.

---

## 1. Pelanggan

### Memesan layanan

1. Buka **Jelajah** (`/discover`) atau tautan halaman bisnis (`/booking/<nama-bisnis>`), lalu tekan **Pesan** pada layanan.
2. Di halaman pemesanan pilih **cabang**, **staf** (atau "Siapa saja" agar sistem memilihkan), dan **jumlah orang** bila layanan mendukung.
3. Pilih **tanggal** pada strip tanggal lalu **jam**. Hanya jam yang benar-benar tersedia yang ditampilkan.
4. Isi catatan dan **kode kupon** (opsional); ringkasan harga di sisi kanan ikut berubah. Harga final selalu dihitung ulang server.
5. Belum masuk? Tombolnya berubah menjadi **Masuk untuk memesan**; setelah login Anda kembali ke halaman yang sama.
6. Tekan **Konfirmasi booking** (layanan tanpa bayar) atau **Lanjut ke pembayaran** (layanan berbayar penuh/deposit).

### Membayar

- Slot **ditahan** selama beberapa menit (tertera di halaman). Selesaikan pembayaran sebelum waktu habis; bila tidak, booking otomatis **kedaluwarsa** dan slot dilepas.
- Di halaman checkout tekan **Bayar sekarang**. Pada instalasi percobaan (mode mock) Anda akan melihat halaman simulasi dengan tombol *Bayar (berhasil)* / *Tolak* / *Kedaluwarsakan*.
- Setelah pembayaran terkonfirmasi, halaman hasil menampilkan **kode booking dan QR** untuk check-in. Email konfirmasi dikirim bila bisnis/platform mengaktifkannya.
- Layanan **deposit**: Anda membayar uang muka di awal; sisanya dapat dilunasi online dari detail booking atau dicatat bisnis saat Anda datang.

### Mengelola booking (`/account`)

| Menu | Isi |
| --- | --- |
| **Ringkasan** | booking mendatang, statistik singkat |
| **Booking Saya** | daftar + filter status; buka detail untuk **QR**, **ubah jadwal**, **batalkan**, dan **tulis ulasan** setelah selesai |
| **Kalender** | booking Anda dalam tampilan bulan/minggu/daftar |
| **Pembayaran** / **Invoice** | riwayat pembayaran dan unduh invoice PDF |
| **Notifikasi** | pemberitahuan (ikon lonceng di bilah atas menampilkan yang terbaru) |
| **Ulasan** | ulasan yang pernah Anda tulis |
| **Profil** | data diri, foto, ganti kata sandi, **2FA (TOTP)**, daftar sesi aktif |

**Pembatalan & refund.** Pembatalan hanya bisa dilakukan sampai batas waktu yang ditetapkan bisnis (default 2 jam sebelum jadwal). Besar refund mengikuti kebijakan bisnis,
default: ≥ 48 jam sebelum jadwal 100%, 24–48 jam 50%, kurang dari itu 0%. Kebijakan tertera di halaman pemesanan dan detail booking.
**Ubah jadwal** dibatasi jendela waktu dan jumlah maksimum yang diatur bisnis; slot baru divalidasi ulang seperti pemesanan baru.

### Keamanan akun

Aktifkan 2FA di **Profil → Keamanan**: pindai QR dengan aplikasi autentikator (Google Authenticator, Authy, dll.) lalu masukkan kode 6 digit.
Anda dapat mengeluarkan perangkat lain lewat daftar sesi. Lupa kata sandi? Gunakan **Lupa kata sandi** di halaman masuk; tautan reset dikirim ke email.

---

## 2. Pemilik / admin / manajer / staf bisnis

### Memulai

1. Daftar lewat **Buat akun → Saya pemilik bisnis** (`/register`), lalu isi data bisnis di `/business/new`. Anda otomatis mendapat paket **Pro uji coba 14 hari**.
2. Urutan penyiapan yang disarankan:
   **Pengaturan** (profil, kebijakan) → **Cabang** (alamat, jam operasional, hari libur) → **Layanan** (harga, durasi, buffer, mode pembayaran) → **Staf** (undang, tetapkan layanan) →
   **Jadwal Kerja** (jam per staf; tanpa jadwal pribadi staf mengikuti jam cabang) → bagikan tautan `/booking/<nama-bisnis>`.

Menu yang tampil mengikuti **izin** peran Anda:

| Peran | Cakupan |
| --- | --- |
| Pemilik | semua, termasuk Langganan |
| Admin Bisnis | semua kecuali Langganan |
| Manajer | booking, kalender, check-in, jadwal, pelanggan (lihat), pembayaran (lihat), ulasan, analitik, laporan |
| Staf | ringkasan, kalender & jadwal, booking yang **ditugaskan kepadanya**, check-in, menyelesaikan layanan |

Bila Anda tergabung di lebih dari satu bisnis, ganti bisnis aktif lewat pemilih **Bisnis Anda** di bagian atas sidebar.

### Booking harian

- **Booking** — daftar dengan filter status/tanggal/cabang/staf. **Booking manual** membuat booking untuk pelanggan walk-in atau via telepon (dapat langsung dikonfirmasi; tidak terkena lead time).
- **Detail booking** — aksi tersedia sesuai status dan izin: **Konfirmasi**, **Check-in**, **Selesai**, **Tidak hadir (no-show)**, **Ubah jadwal**, **Batalkan** (dengan persentase refund pilihan Anda),
  **Catat pembayaran** (tunai/transfer; mis. pelunasan deposit), **Refund manual**, dan **Catatan** internal. Riwayat status tampil sebagai timeline.
- **Check-in** — masukkan kode booking atau isi dari QR pelanggan; daftar booking hari ini ada di bawahnya.
- **Kalender** — tampilan bulan/minggu/hari/daftar; klik event untuk membuka detail. Filter cabang/staf tersedia.

### Katalog & tim

- **Layanan** — nama, deskripsi, foto, harga (+ harga diskon), durasi, **buffer** antar layanan, kapasitas, jumlah orang maksimum, **harga per orang**,
  mode pembayaran (*tanpa bayar / uang muka / bayar penuh*; deposit berupa persen atau nominal), cabang tempat tersedia, kategori. Juga **resource** (ruang/meja/alat).
- **Cabang** — alamat, zona waktu, **jam operasional** per hari, **hari libur / blok waktu**.
- **Staf** — undang lewat email (peran Admin/Manajer/Staf), tetapkan layanan yang dapat dilayani, warna di kalender, nonaktifkan.
- **Jadwal Kerja** — jam kerja & istirahat per hari untuk tiap staf, serta blok waktu (cuti/izin).

### Pelanggan, promosi, ulasan

- **Pelanggan (CRM)** — daftar dengan pencarian, segmen (Baru, Reguler, VIP, Tidak aktif, Blacklist), **tag**, catatan, riwayat booking, dan **blacklist** (pelanggan ter-blacklist tidak dapat memesan online).
- **Promosi** — kupon persen/nominal dengan minimum belanja, batas diskon, masa berlaku, dan kuota. Aktif/nonaktifkan atau hapus kapan saja.
- **Ulasan** — balas, sembunyikan/tampilkan, atau **laporkan** ke admin platform bila melanggar aturan.

### Uang & laporan

- **Pembayaran** — tab *Transaksi* dan *Refund*; coba ulang refund yang gagal atau tandai selesai manual (transfer di luar gateway).
- **Analitik** — tren pendapatan, status booking, jam tersibuk, layanan terpopuler, peta panas booking (hari × jam), performa staf dan cabang; pilih rentang 7/30/90/365 hari atau tanggal sendiri.
- **Laporan** — ekspor CSV / Excel / PDF untuk booking, pembayaran, pelanggan, pendapatan, layanan, dan staf pada rentang pilihan.

### Pengaturan & langganan

- **Pengaturan → Profil**: nama, kategori, kontak, zona waktu, deskripsi, logo & sampul (maks. 5 MB). **Kebijakan**: auto-konfirmasi, interval slot, pemesanan minimal sebelum (lead time),
  maksimal hari ke depan, batas waktu bayar (masa tahan slot), jendela check-in, jam pengingat, batas pembatalan & jadwal ulang, **tingkat refund**, teks kebijakan, dan poin loyalitas per Rp 10.000.
  **Notifikasi**: ubah template email dan lihat log pengiriman (terkirim/gagal/dilewati).
- **Langganan**: pemakaian terhadap batas paket, ganti paket (upgrade lewat pembayaran **tanpa prorata**; downgrade berlaku di akhir periode dan ditolak bila pemakaian melebihi batas paket tujuan),
  batalkan perpanjangan, dan unduh invoice. Saat batas tercapai (mis. jumlah staf), aksi tambah akan ditolak dengan pesan yang menyebut batasnya.

---

## 3. Super admin (`/admin`)

- **Ringkasan & Analitik** — pertumbuhan bisnis/pengguna, volume dan pendapatan platform.
- **Bisnis** — cari, aktifkan/tangguhkan bisnis (bisnis tertangguhkan tidak dapat menerima booking).
- **Pengguna** — cari, aktifkan/blokir akun.
- **Langganan** — atur paket sebuah bisnis secara manual (paket + jumlah hari) dan ubah definisi paket (harga, batas).
- **Transaksi** — seluruh pembayaran lintas bisnis.
- **Moderasi Ulasan** — tinjau ulasan yang dilaporkan: sembunyikan atau pulihkan.
- **Audit Log** — jejak tindakan penting (siapa, apa, kapan, IP).
- **Kesehatan Sistem** — status & latensi database, versi, ukuran; lingkungan, uptime, versi Node, memori; ringkasan konfigurasi pembayaran/email/WhatsApp/penyimpanan; antrean & anomali (refund tertunda, booking pending melewati batas — tanda worker tertinggal, notifikasi/pembayaran gagal 24 jam, event webhook); dan daftar berkas backup di `BACKUP_DIR`.
- **Konfigurasi** — nama aplikasi, kontak, dan **mode pemeliharaan**. Saat aktif, pengunjung selain super admin melihat halaman 503 berisi pesan Anda;
  halaman masuk dan `/api/*` (termasuk webhook pembayaran) tetap berfungsi.

Super admin pertama dibuat dengan menaikkan peran sebuah akun lewat SQL (lihat [DATABASE.md](DATABASE.md#bootstrap-npm-run-dbbootstrap)); pada data demo akunnya `admin@reservio.test`.

---

## Pertanyaan umum

**Saya sudah bayar tetapi booking masih menunggu.** Konfirmasi datang dari notifikasi gateway; biasanya hitungan detik. Muat ulang halaman hasil; bila tetap tertunda, bisnis dapat memeriksa di **Pembayaran**.
Jika pembayaran masuk setelah booking kedaluwarsa, uang Anda **otomatis dikembalikan**.

**Slot yang saya pilih "baru saja diambil".** Dua orang memesan jam yang sama; sistem hanya mengizinkan satu. Pilih jam lain — daftar jam diperbarui otomatis.

**Bagaimana staf melihat jadwalnya?** Menu **Kalender** dan **Booking** hanya menampilkan booking yang ditugaskan kepadanya.
