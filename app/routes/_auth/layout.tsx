import { Link, Outlet } from "@remix-run/react";
import { CalendarCheck, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "~/components/shared/logo";
import { ThemeToggle } from "~/components/shared/theme-toggle";

const POINTS = [
  { icon: CalendarCheck, title: "Booking tanpa tabrakan", text: "Slot dikunci di server sehingga tidak pernah ada jadwal ganda." },
  { icon: Sparkles, title: "Otomatis & rapi", text: "Pengingat, pembayaran, invoice, dan laporan dalam satu dashboard." },
  { icon: ShieldCheck, title: "Aman untuk banyak bisnis", text: "Data setiap bisnis terisolasi penuh (multi-tenant)." },
];

export default function AuthLayout() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="bg-aurora relative hidden flex-col justify-between overflow-hidden border-r border-border p-10 lg:flex">
        <Logo />
        <div className="max-w-md space-y-8">
          <div className="space-y-3">
            <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
              Kelola reservasi bisnis Anda dengan <span className="text-gradient">lebih pintar</span>.
            </h2>
            <p className="text-muted-foreground">Dari salon hingga klinik, studio hingga restoran — satu platform untuk jadwal, pelanggan, dan pembayaran.</p>
          </div>
          <ul className="space-y-5">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"><p.icon className="size-5" /></span>
                <div>
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-sm text-muted-foreground">{p.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Reservio</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between p-4 lg:justify-end">
          <div className="lg:hidden"><Logo /></div>
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-12">
          <Outlet />
          <p className="mt-8 text-center text-xs text-muted-foreground">
            Dengan melanjutkan Anda menyetujui <Link to="/legal/terms" className="underline">Syarat</Link> & <Link to="/legal/privacy" className="underline">Kebijakan Privasi</Link>.
          </p>
        </div>
      </main>
    </div>
  );
}
