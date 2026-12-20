import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";

const PAGES: Record<string, { title: string; sections: [string, string][] }> = {
  terms: {
    title: "Syarat & Ketentuan",
    sections: [
      ["1. Penggunaan layanan", "Reservio menyediakan platform reservasi yang menghubungkan pelanggan dengan bisnis layanan. Anda bertanggung jawab atas keakuratan data yang Anda masukkan dan atas keamanan akun Anda."],
      ["2. Booking & pembayaran", "Booking bersifat mengikat setelah dikonfirmasi. Pembayaran diproses oleh penyedia pembayaran pihak ketiga. Kebijakan pembatalan dan refund ditetapkan oleh masing-masing bisnis dan ditampilkan sebelum Anda memesan."],
      ["3. Tanggung jawab bisnis", "Bisnis bertanggung jawab atas layanan yang diberikan, jadwal, harga, dan kepatuhan terhadap peraturan yang berlaku. Reservio bukan penyedia layanan yang dipesan."],
      ["4. Langganan", "Paket berbayar ditagih per periode dan dapat dihentikan kapan saja pada akhir periode berjalan. Pembatasan paket diterapkan sesuai paket aktif."],
      ["5. Perubahan", "Syarat ini dapat diperbarui. Penggunaan berkelanjutan setelah perubahan berarti Anda menyetujui syarat terbaru."],
    ],
  },
  privacy: {
    title: "Kebijakan Privasi",
    sections: [
      ["Data yang kami kumpulkan", "Nama, email, nomor telepon, riwayat booking, dan data pembayaran yang diperlukan untuk menjalankan layanan. Kami tidak menyimpan nomor kartu pembayaran."],
      ["Penggunaan data", "Data dipakai untuk memproses booking, mengirim notifikasi, mencegah penyalahgunaan, dan meningkatkan layanan. Bisnis hanya melihat data pelanggan yang memesan di bisnis tersebut."],
      ["Penyimpanan & keamanan", "Kata sandi disimpan dalam bentuk hash. Akses antar bisnis terisolasi dan aktivitas penting dicatat. Koneksi dienkripsi melalui HTTPS."],
      ["Hak Anda", "Anda dapat memperbarui profil, mengunduh data booking Anda, dan meminta penghapusan akun melalui halaman Kontak."],
    ],
  },
};

export async function loader({ params }: LoaderFunctionArgs) {
  const page = PAGES[params.page ?? ""];
  if (!page) throw new Response("Halaman tidak ditemukan", { status: 404 });
  return json(page);
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [{ title: `${data?.title ?? "Legal"} — Reservio` }];

export default function Legal() {
  const page = useLoaderData<typeof loader>();
  return (
    <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{page.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Dokumen templat — sesuaikan dengan konsultasi hukum sebelum rilis produksi.</p>
      <div className="mt-8 space-y-6">
        {page.sections.map(([h, b]) => <section key={h}><h2 className="mb-1.5 text-lg font-semibold">{h}</h2><p className="leading-relaxed text-muted-foreground">{b}</p></section>)}
      </div>
    </article>
  );
}
