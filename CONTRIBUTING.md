# Panduan Kontribusi

Terima kasih telah tertarik berkontribusi pada Reservio! Panduan ini membantu Anda memulai.

## Prasyarat

- Node.js ≥ 20
- PostgreSQL 16 (atau Docker)
- Git

## Setup Pengembangan Lokal

```bash
# 1. Fork dan clone repositori
git clone https://github.com/muhammadraihan12732-netizen/reservio.git
cd reservio

# 2. Install dependensi
npm install

# 3. Salin dan isi variabel lingkungan
cp .env.example .env
# Edit .env: isi DATABASE_URL dan SESSION_SECRET (min. 32 karakter acak)

# 4. Setup database
npm run db:setup     # buat tabel + constraint + data inti
npm run db:seed      # data demo (opsional)

# 5. Jalankan development server
npm run dev          # http://localhost:3000
```

## Struktur Branch

| Branch | Fungsi |
|--------|--------|
| `main` | Kode produksi yang stabil |
| `dev` | Branch pengembangan utama |
| `feat/<nama>` | Fitur baru |
| `fix/<nama>` | Perbaikan bug |
| `chore/<nama>` | Pemeliharaan, refactor |

## Alur Kontribusi

1. **Fork** repositori ini
2. Buat branch baru dari `main`: `git checkout -b feat/nama-fitur`
3. Tulis kode + test
4. Jalankan test: `npm test`
5. Commit dengan format konvensional (lihat bawah)
6. Push dan buat **Pull Request** ke branch `main`

## Format Commit (Conventional Commits)

```
<type>(<scope>): <deskripsi singkat>

[body opsional]
```

| Type | Kapan dipakai |
|------|--------------|
| `feat` | Fitur baru |
| `fix` | Perbaikan bug |
| `docs` | Perubahan dokumentasi |
| `style` | Format, spasi (bukan logika) |
| `refactor` | Refactor tanpa fitur/fix baru |
| `test` | Menambah/mengubah test |
| `chore` | Build, dependency, config |

**Contoh:**
```
feat(booking): tambah validasi kapasitas grup
fix(payment): perbaiki race condition webhook idempoten
docs(readme): update instruksi instalasi Docker
```

## Aturan Kode

- **TypeScript strict** — tidak ada `any` yang tidak diperlukan
- **Isolasi tenant** — setiap query DB **wajib** menyertakan `businessId`
- **Validasi server** — input dari klien selalu divalidasi dengan Zod di server
- **Tidak ada kredensial hardcoded** — gunakan `env.server.ts`
- **Backward compatible** — jangan hapus export/fungsi yang sudah ada
- Ikuti konvensi penamaan file yang sudah ada (`.server.ts`, `.schema.ts`, dll.)

## Menjalankan Test

```bash
npm test                    # unit test (tanpa database)
npm run test:integration    # butuh TEST_DATABASE_URL
npm run test:e2e            # butuh server + database ter-seed
npm run typecheck           # TypeScript check
```

## Melaporkan Bug

Buat Issue dengan label `bug` dan sertakan:
- Langkah reproduksi
- Perilaku yang diharapkan vs aktual
- Versi Node.js dan OS
- Screenshot/log error (hapus data sensitif)

## Mengusulkan Fitur

Buat Issue dengan label `enhancement` dan jelaskan:
- Masalah yang ingin diselesaikan
- Solusi yang diusulkan
- Alternatif yang sudah dipertimbangkan

## Lisensi

Dengan berkontribusi, Anda setuju bahwa kontribusi Anda akan dilisensikan di bawah lisensi yang sama dengan proyek ini.
