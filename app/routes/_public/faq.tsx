import type { MetaFunction } from "@remix-run/node";
import { Link } from "@remix-run/react";
import { ChevronDown } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";

export const meta: MetaFunction = () => [{ title: "FAQ — Reservio" }];

const FAQ = [
  ["Bagaimana cara memesan layanan?", "Buka halaman bisnis, pilih layanan, tanggal, jam, dan staf (opsional), lalu konfirmasi. Jika bisnis meminta pembayaran, Anda diarahkan ke halaman pembayaran."],
  ["Berapa lama slot ditahan sebelum dibayar?", "Booking yang membutuhkan pembayaran ditahan beberapa menit (default 30). Jika belum dibayar, booking otomatis kedaluwarsa dan slot dilepas."],
  ["Apakah saya bisa membatalkan atau menjadwal ulang?", "Bisa, dari menu Booking Saya, selama masih dalam batas waktu yang ditetapkan bisnis. Refund mengikuti kebijakan bisnis (semakin dekat jadwal, semakin kecil persentasenya)."],
  ["Metode pembayaran apa yang tersedia?", "Pembayaran online diproses melalui Midtrans (kartu, transfer bank/VA, e-wallet, QRIS) tergantung konfigurasi. Bisnis juga dapat mencatat pembayaran tunai di lokasi."],
  ["Bagaimana jika saya sudah membayar tetapi slot sudah kedaluwarsa?", "Sistem otomatis mengembalikan dana penuh jika pembayaran masuk setelah booking kedaluwarsa atau dibatalkan."],
  ["Bagaimana cara mendaftarkan bisnis saya?", "Daftar sebagai Pemilik bisnis, lengkapi profil, tambahkan cabang, layanan, dan jam operasional. Paket gratis cukup untuk mulai."],
  ["Apakah data bisnis saya aman?", "Setiap bisnis terisolasi (multi-tenant), akses berbasis peran, kata sandi di-hash, dan aktivitas penting dicatat dalam audit log."],
  ["Apa itu check-in QR?", "Setiap booking memiliki kode QR unik. Staf memindai/memasukkan kode di menu Check-in untuk menandai pelanggan hadir."],
];

export default function Faq() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Pertanyaan yang sering diajukan</h1>
      <p className="mt-2 text-muted-foreground">Tidak menemukan jawabannya? <Link to="/contact" className="text-primary hover:underline">Hubungi kami</Link>.</p>
      <div className="mt-8 space-y-3">
        {FAQ.map(([q, a]) => (
          <details key={q} className="group rounded-xl border border-border bg-card/60 p-4 open:border-primary/40">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">{q}<ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /></summary>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
      <div className="mt-10 text-center"><Link to="/register" className={buttonVariants()}>Mulai sekarang</Link></div>
    </div>
  );
}
