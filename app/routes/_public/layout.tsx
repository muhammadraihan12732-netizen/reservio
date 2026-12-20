import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, Outlet, useLoaderData, useNavigation } from "@remix-run/react";
import { LayoutDashboard, Menu, X } from "lucide-react";
import { useState } from "react";
import { Logo } from "~/components/shared/logo";
import { ThemeToggle } from "~/components/shared/theme-toggle";
import { ProgressBar } from "~/components/shared/progress-bar";
import { buttonVariants } from "~/components/ui/button";
import { defaultAreaFor, getUser } from "~/lib/auth.server";
import { cn } from "~/lib/utils/cn";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await getUser(request);
  return json({ user: user ? { name: user.fullName, area: defaultAreaFor(user) } : null });
}

const NAV = [
  { to: "/discover",  label: "Temukan Bisnis" },
  { to: "/#fitur",    label: "Fitur" },
  { to: "/#harga",    label: "Harga" },
  { to: "/faq",       label: "FAQ" },
  { to: "/contact",   label: "Kontak" },
];

export default function PublicLayout() {
  const { user } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const loading = navigation.state === "loading";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col">
      {/* upgrade v5: top loading bar */}
      <ProgressBar loading={loading} />

      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />

          {/* Nav desktop */}
          <nav aria-label="Navigasi publik" className="hidden items-center gap-1 md:flex">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="hover-underline rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
              >
                {n.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <Link to={user.area} className={buttonVariants({ size: "sm" })}>
                <LayoutDashboard /> Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  Masuk
                </Link>
                <Link to="/register" className={buttonVariants({ size: "sm", className: "btn-glow" })}>
                  Daftar gratis
                </Link>
              </>
            )}

            {/* Tombol hamburger mobile */}
            <button
              type="button"
              className="flex size-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-accent/50 md:hidden"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Tutup menu" : "Buka menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </div>

        {/* Nav desktop scroll (kecil) */}
        <nav
          aria-label="Navigasi seluler"
          className="flex gap-1 overflow-x-auto border-t border-border/60 px-3 py-1.5 md:hidden"
          aria-hidden={mobileMenuOpen}
        >
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="shrink-0 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {n.label}
            </Link>
          ))}
        </nav>

        {/* Mobile fullscreen menu */}
        {mobileMenuOpen && (
          <div className="glass-strong animate-slide-up absolute inset-x-0 top-full z-50 border-b border-border p-6 md:hidden">
            <nav className="flex flex-col gap-2">
              {NAV.map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-medium transition-colors hover:bg-accent/60"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
              {user ? (
                <Link
                  to={user.area}
                  onClick={() => setMobileMenuOpen(false)}
                  className={buttonVariants({ className: "w-full" })}
                >
                  <LayoutDashboard /> Dashboard
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className={buttonVariants({ variant: "outline", className: "w-full" })}
                  >
                    Masuk
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className={buttonVariants({ className: "w-full btn-glow" })}
                  >
                    Daftar gratis
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      {/* Footer upgrade v5 */}
      <footer className="border-t border-border bg-card/30">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
          <div className="space-y-3 md:col-span-2">
            <Logo />
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Platform reservasi pintar untuk salon, klinik, studio, restoran, dan bisnis
              layanan lainnya di Indonesia. Booking 24/7, tanpa double booking.
            </p>
            {/* Social links */}
            <div className="flex gap-3 pt-1">
              {[
                { label: "Instagram", icon: "IG", href: "#" },
                { label: "Twitter/X", icon: "X", href: "#" },
                { label: "LinkedIn", icon: "in", href: "#" },
              ].map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  aria-label={s.label}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-lg border border-border",
                    "text-xs font-bold text-muted-foreground transition-all",
                    "hover:border-primary/50 hover:bg-primary/10 hover:text-primary",
                  )}
                >
                  {s.icon}
                </a>
              ))}
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <p className="font-semibold">Produk</p>
            <div className="flex flex-col gap-1.5">
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/discover">Temukan bisnis</Link>
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/register?type=business">Daftarkan bisnis</Link>
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/#harga">Harga</Link>
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/#fitur">Fitur</Link>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <p className="font-semibold">Bantuan</p>
            <div className="flex flex-col gap-1.5">
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/faq">FAQ</Link>
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/contact">Hubungi kami</Link>
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/legal/terms">Syarat & Ketentuan</Link>
              <Link className="hover-underline text-muted-foreground hover:text-foreground w-fit" to="/legal/privacy">Kebijakan Privasi</Link>
            </div>
          </div>
        </div>

        <div className="border-t border-border px-4 py-4 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 sm:flex-row">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} Reservio. Seluruh hak dilindungi.
            </p>
            <p className="text-xs text-muted-foreground">
              Dibuat dengan ❤ untuk bisnis Indonesia
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
