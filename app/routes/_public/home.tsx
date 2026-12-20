import type { MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import {
  ArrowRight,
  BarChart3,
  Bell,
  CalendarClock,
  Check,
  CreditCard,
  Globe2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { ICONS } from "~/components/shared/icons";
import { listCategories } from "~/modules/businesses/businesses.server";
import { listPlans, parseLimits } from "~/modules/subscriptions/subscriptions.server";
import { LIMIT_LABEL } from "~/modules/subscriptions/plans";
import { formatRupiah } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";

export const meta: MetaFunction = () => [
  { title: "Reservio — Platform Booking & Reservasi Cerdas" },
  {
    name: "description",
    content:
      "Kelola reservasi, jadwal staf, pembayaran, dan pelanggan dalam satu platform. Booking tanpa tabrakan jadwal untuk salon, klinik, studio, dan bisnis layanan Indonesia.",
  },
  { name: "og:title", content: "Reservio — Platform Booking & Reservasi Cerdas" },
  { name: "og:description", content: "Pelanggan memesan 24/7, Anda fokus melayani." },
];

export async function loader() {
  const [categories, plans] = await Promise.all([listCategories(), listPlans()]);
  return json({
    categories: categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon })),
    plans: plans.map((p) => ({
      key: p.key,
      name: p.name,
      priceMonthly: p.priceMonthly,
      priceYearly: p.priceYearly,
      trialDays: p.trialDays,
      limits: parseLimits(p.limits),
    })),
  });
}

const FEATURES = [
  {
    icon: CalendarClock,
    title: "Booking tanpa tabrakan",
    text: "Advisory lock + exclusion constraint PostgreSQL mencegah double booking, bahkan saat ramai bersamaan.",
    highlight: true,
  },
  {
    icon: Users,
    title: "Multi cabang & staf",
    text: "Jadwal kerja, cuti, istirahat, dan blok waktu per staf serta per cabang — semua dalam satu panel.",
  },
  {
    icon: CreditCard,
    title: "Pembayaran & refund",
    text: "Deposit atau lunas via Midtrans, invoice PDF otomatis, refund bertingkat sesuai kebijakan bisnis Anda.",
  },
  {
    icon: Bell,
    title: "Pengingat otomatis",
    text: "Email dan notifikasi dalam aplikasi untuk konfirmasi, pengingat H-24, dan setiap perubahan jadwal.",
  },
  {
    icon: QrCode,
    title: "Check-in QR",
    text: "Setiap booking punya kode QR unik untuk verifikasi cepat di lokasi — tanpa antre, tanpa kertas.",
  },
  {
    icon: BarChart3,
    title: "Analitik & laporan",
    text: "Pendapatan, jam sibuk, layanan terlaris, kinerja staf — ekspor ke CSV, Excel, PDF kapan saja.",
  },
  {
    icon: ShieldCheck,
    title: "Aman & multi-tenant",
    text: "Data tiap bisnis terisolasi sempurna, akses RBAC, audit log lengkap, dan 2FA TOTP.",
  },
  {
    icon: Sparkles,
    title: "CRM pelanggan",
    text: "Riwayat booking, catatan, tag VIP, segmentasi otomatis, blacklist, dan poin loyalitas.",
  },
];

const STATS = [
  { value: "99.9%", label: "Uptime platform" },
  { value: "< 100ms", label: "Respons rata-rata" },
  { value: "0", label: "Double booking" },
  { value: "24/7", label: "Booking online" },
];

const HOW = [
  {
    step: "01",
    title: "Daftarkan bisnis",
    text: "Buat akun, tambahkan layanan, staf, dan jam operasional. Siap dalam hitungan menit.",
  },
  {
    step: "02",
    title: "Bagikan tautan",
    text: "Pelanggan langsung bisa booking dari halaman bisnis Anda — tanpa unduh aplikasi.",
  },
  {
    step: "03",
    title: "Kelola dari satu tempat",
    text: "Konfirmasi, reschedule, check-in, pembayaran, dan laporan semuanya di dashboard Anda.",
  },
];

const MOCK_BOOKINGS = [
  { time: "09:00", service: "Potong rambut + creambath", customer: "Dinda A.", status: "Dikonfirmasi", tone: "success" },
  { time: "10:30", service: "Facial brightening", customer: "Sari W.", status: "Check-in", tone: "info" },
  { time: "13:00", service: "Hair coloring", customer: "Maya P.", status: "Bayar dulu", tone: "warning" },
  { time: "15:30", service: "Konsultasi gigi", customer: "Budi S.", status: "Dikonfirmasi", tone: "success" },
] as const;

export default function Home() {
  const { categories, plans } = useLoaderData<typeof loader>();

  return (
    <>
      {/* ─── Hero ─── */}
      <section className="bg-aurora relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 right-0 h-[600px] w-[600px] rounded-full opacity-20"
          style={{
            background: "radial-gradient(circle, hsl(var(--primary)) 0%, transparent 70%)",
            filter: "blur(80px)",
          }}
        />
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-32">
          <div className="animate-fade-in space-y-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="gap-1.5 px-3 py-1 text-xs">
                <Sparkles className="size-3.5" /> Platform reservasi untuk Indonesia
              </Badge>
              <Badge variant="outline" className="gap-1.5 px-3 py-1 text-xs text-muted-foreground">
                <Zap className="size-3.5 text-warning" /> Tanpa double booking
              </Badge>
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
              Reservasi bisnis Anda,{" "}
              <span className="text-gradient">tanpa ribet</span>.
            </h1>

            <p className="max-w-xl text-lg text-muted-foreground">
              Pelanggan memesan 24/7, Anda fokus melayani. Jadwal, pembayaran,
              pengingat, dan laporan berjalan otomatis dalam satu dashboard.
            </p>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/register?type=business"
                className={buttonVariants({ size: "lg", className: "btn-glow" })}
              >
                Mulai gratis <ArrowRight className="size-4" />
              </Link>
              <Link to="/discover" className={buttonVariants({ size: "lg", variant: "outline" })}>
                Cari layanan
              </Link>
            </div>

            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {["Tanpa kartu kredit", "Paket gratis selamanya", "Siap pakai dalam menit"].map(
                (t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-success" /> {t}
                  </li>
                ),
              )}
            </ul>
          </div>

          {/* Mock dashboard */}
          <div className="animate-slide-up relative" aria-hidden>
            <div
              className="absolute -inset-4 rounded-3xl opacity-30"
              style={{
                background: "radial-gradient(circle, hsl(var(--primary) / 0.4), transparent 70%)",
                filter: "blur(40px)",
              }}
            />
            <Card className="glass relative space-y-3 p-5 shadow-[var(--shadow-glow)]">
              <div className="flex items-center justify-between">
                <p className="font-semibold">Booking hari ini</p>
                <span className="flex items-center gap-1.5 text-xs text-success">
                  <span className="size-1.5 animate-pulse rounded-full bg-success" />
                  Live
                </span>
              </div>
              {MOCK_BOOKINGS.map((b) => (
                <div
                  key={b.time}
                  className="flex items-center gap-3 rounded-xl border border-border bg-background/40 p-3 transition-colors hover:bg-background/60"
                >
                  <span className="rounded-lg bg-primary/15 px-2.5 py-1.5 text-sm font-semibold text-primary">
                    {b.time}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{b.service}</p>
                    <p className="text-xs text-muted-foreground">{b.customer}</p>
                  </div>
                  <Badge tone={b.tone} className="shrink-0 text-xs">
                    {b.status}
                  </Badge>
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2 pt-1">
                {[
                  { label: "Selesai", value: "8", icon: Check },
                  { label: "Pendapatan", value: "2.4jt", icon: TrendingUp },
                  { label: "Rating", value: "4.9", icon: Star },
                ].map((s) => (
                  <div key={s.label} className="rounded-lg bg-primary/10 p-2 text-center">
                    <p className="text-sm font-bold text-primary">{s.value}</p>
                    <p className="text-[10px] text-muted-foreground">{s.label}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* ─── Statistik platform ─── */}
      <section className="border-y border-border bg-card/20">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-px px-4 sm:px-6 md:grid-cols-4">
          {STATS.map((s) => (
            <div
              key={s.label}
              className="animate-fade-in flex flex-col items-center px-6 py-8 text-center"
            >
              <p className="text-3xl font-extrabold text-gradient">{s.value}</p>
              <p className="mt-1 text-sm text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ─── Kategori ─── */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Jelajahi kategori</h2>
            <p className="mt-1 text-muted-foreground">Temukan layanan yang Anda butuhkan.</p>
          </div>
          <Link to="/discover" className="text-sm font-medium text-primary hover:underline">
            Lihat semua →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {categories.map((c, i) => {
            const Icon = (c.icon && ICONS[c.icon]) || Sparkles;
            return (
              <Link
                key={c.id}
                to={`/discover?category=${c.id}`}
                className="card-hover group flex items-center gap-3 rounded-xl border border-border bg-card/60 p-4 transition-all"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <span className="flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary transition-transform group-hover:scale-110">
                  <Icon className="size-5" />
                </span>
                <span className="text-sm font-medium">{c.name}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ─── Fitur ─── */}
      <section id="fitur" className="border-y border-border bg-card/30 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <Badge className="mb-4 gap-1.5">
              <Globe2 className="size-3.5" /> Teknologi kelas enterprise
            </Badge>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Semua yang dibutuhkan bisnis layanan
            </h2>
            <p className="mt-3 text-muted-foreground">
              Dibangun dengan fondasi kuat: transaksi database berlapis, penguncian advisory
              PostgreSQL, dan pembayaran idempoten.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <Card
                key={f.title}
                className={cn(
                  "card-hover animate-fade-in space-y-3 p-5",
                  f.highlight && "border-primary/40 bg-primary/5",
                )}
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <span
                  className={cn(
                    "flex size-11 items-center justify-center rounded-xl",
                    f.highlight
                      ? "bg-gradient-brand text-primary-foreground"
                      : "bg-primary/15 text-primary",
                  )}
                >
                  <f.icon className="size-5" />
                </span>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Cara kerja ─── */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="mx-auto mb-12 max-w-xl text-center">
          <h2 className="text-3xl font-bold tracking-tight">Mulai dalam 3 langkah</h2>
          <p className="mt-2 text-muted-foreground">
            Tidak perlu keahlian teknis. Tidak perlu integrasi rumit.
          </p>
        </div>
        <div className="relative grid gap-8 md:grid-cols-3">
          <div
            aria-hidden
            className="absolute left-0 right-0 top-6 hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block"
          />
          {HOW.map((h, i) => (
            <div
              key={h.step}
              className="animate-fade-in relative flex flex-col gap-4 text-center"
              style={{ animationDelay: `${i * 100}ms` }}
            >
              <div className="mx-auto flex size-12 items-center justify-center rounded-full border-2 border-primary bg-background text-sm font-bold text-primary">
                {h.step}
              </div>
              <div>
                <h3 className="font-semibold">{h.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{h.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ─── Harga ─── */}
      <section id="harga" className="border-y border-border bg-card/20 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Harga sederhana</h2>
            <p className="mt-2 text-muted-foreground">
              Mulai gratis, upgrade saat bisnis Anda tumbuh. Tidak ada biaya tersembunyi.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {plans.map((p, i) => {
              const featured = p.key === "PRO";
              return (
                <Card
                  key={p.key}
                  className={cn(
                    "animate-fade-in relative flex flex-col gap-6 p-6 transition-all",
                    featured
                      ? "scale-[1.02] border-primary shadow-[var(--shadow-glow)]"
                      : "card-hover",
                  )}
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  {featured && (
                    <Badge className="absolute -top-3 left-6 shadow-sm">✨ Paling populer</Badge>
                  )}
                  <div>
                    <h3 className="text-lg font-semibold">{p.name}</h3>
                    <p className="mt-2">
                      <span className="text-3xl font-extrabold">
                        {p.priceMonthly === 0 ? "Gratis" : formatRupiah(p.priceMonthly)}
                      </span>
                      {p.priceMonthly > 0 && (
                        <span className="text-sm text-muted-foreground"> /bulan</span>
                      )}
                    </p>
                    {p.priceYearly > 0 && (
                      <p className="text-xs text-success">
                        {formatRupiah(p.priceYearly / 12)}/bln saat tagihan tahunan
                      </p>
                    )}
                    {p.trialDays > 0 && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Coba gratis {p.trialDays} hari
                      </p>
                    )}
                  </div>
                  <ul className="flex-1 space-y-2.5 text-sm">
                    {(Object.keys(LIMIT_LABEL) as (keyof typeof LIMIT_LABEL)[]).map((k) => (
                      <li key={k} className="flex items-center gap-2">
                        <Check className="size-4 shrink-0 text-success" />
                        {LIMIT_LABEL[k]}:{" "}
                        <strong>{p.limits[k] === -1 ? "Tanpa batas" : p.limits[k]}</strong>
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/register?type=business"
                    className={buttonVariants({
                      variant: featured ? "default" : "outline",
                      className: "w-full",
                    })}
                  >
                    Pilih {p.name}
                  </Link>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* ─── CTA akhir ─── */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <Card className="bg-gradient-brand relative overflow-hidden border-0 p-12 text-center text-primary-foreground">
          <div
            aria-hidden
            className="absolute -right-20 -top-20 size-64 rounded-full bg-white/10"
          />
          <div
            aria-hidden
            className="absolute -bottom-16 -left-16 size-48 rounded-full bg-white/5"
          />
          <div className="relative">
            <Badge variant="outline" className="mb-4 border-white/30 text-white">
              Gratis selamanya untuk paket Starter
            </Badge>
            <h2 className="text-3xl font-bold sm:text-4xl">
              Siap menerima booking pertama Anda?
            </h2>
            <p className="mx-auto mt-3 max-w-xl opacity-90">
              Buat akun, tambahkan layanan, bagikan tautan booking. Selesai dalam hitungan menit —
              tanpa kartu kredit.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link
                to="/register?type=business"
                className={buttonVariants({
                  variant: "secondary",
                  size: "lg",
                  className: "shadow-lg",
                })}
              >
                Daftarkan bisnis Anda <ArrowRight className="size-4" />
              </Link>
              <Link
                to="/discover"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className: "border-white/30 text-white hover:bg-white/10 hover:text-white",
                })}
              >
                Lihat demo bisnis
              </Link>
            </div>
          </div>
        </Card>
      </section>
    </>
  );
}
