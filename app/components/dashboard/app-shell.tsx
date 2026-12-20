import { Form, Link, NavLink, useNavigation } from "@remix-run/react";
import { ChevronsUpDown, LogOut, Menu, Plus, Shield, Store, User } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Avatar } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "~/components/ui/dropdown-menu";
import { ICONS } from "~/components/shared/icons";
import { Logo } from "~/components/shared/logo";
import { NotificationBell } from "~/components/shared/notification-bell";
import { ThemeToggle } from "~/components/shared/theme-toggle";
// upgrade v5
import { ProgressBar } from "~/components/shared/progress-bar";
import { cn } from "~/lib/utils/cn";
import type { NavItem } from "~/lib/constants/navigation";

export type ShellUser = { fullName: string; email: string; avatarUrl: string | null; isAdmin: boolean; hasBusiness: boolean };
export type ShellBusiness = { id: string; name: string };

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav aria-label="Navigasi utama" className="flex flex-col gap-0.5">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            prefetch="intent"
            onClick={onNavigate}
            className={({ isActive }) => cn("group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors", isActive ? "bg-primary/15 text-primary shadow-[inset_2px_0_0_hsl(var(--primary))]" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}
          >
            {Icon && <Icon className="size-[18px] shrink-0" aria-hidden />}
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

export function AppShell({
  area, areaLabel, nav, user, businesses, activeBusinessId, sidebarFooter, children,
}: {
  area: "customer" | "business" | "admin";
  areaLabel: string;
  nav: NavItem[];
  user: ShellUser;
  businesses?: ShellBusiness[];
  activeBusinessId?: string;
  sidebarFooter?: ReactNode;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigation = useNavigation();
  const loading = navigation.state === "loading";
  const active = businesses?.find((b) => b.id === activeBusinessId);
  const notifHref = area === "customer" ? "/account/notifications" : area === "business" ? "/business" : "/admin";

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex items-center justify-between px-1"><Logo to={area === "customer" ? "/account" : area === "business" ? "/business" : "/admin"} /></div>
      <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">{areaLabel}</p>
      {area === "business" && businesses && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="flex w-full items-center gap-2 rounded-xl border border-border bg-card/60 px-3 py-2 text-left text-sm transition-colors hover:bg-accent/50" aria-label="Pilih bisnis">
              <span className="flex size-7 items-center justify-center rounded-lg bg-primary/15 text-primary"><Store className="size-4" /></span>
              <span className="min-w-0 flex-1 truncate font-medium">{active?.name ?? "Pilih bisnis"}</span>
              <ChevronsUpDown className="size-4 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel>Bisnis Anda</DropdownMenuLabel>
            {businesses.map((b) => (
              <Form method="post" action="/business/switch" key={b.id}>
                <input type="hidden" name="businessId" value={b.id} />
                <DropdownMenuItem asChild><button type="submit" className={cn("w-full", b.id === activeBusinessId && "font-semibold text-primary")}>{b.name}</button></DropdownMenuItem>
              </Form>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><Link to="/business/new"><Plus /> Tambah bisnis</Link></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2"><NavList items={nav} onNavigate={onNavigate} /></div>
      {sidebarFooter}
    </div>
  );

  return (
    <div className="bg-aurora min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Lewati ke konten</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-sidebar/90 backdrop-blur-xl lg:block">{sidebar()}</aside>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="!left-0 !top-0 !h-full !max-h-none !w-72 !max-w-none !translate-x-0 !translate-y-0 !rounded-none !border-y-0 !border-l-0 bg-sidebar !p-0 lg:hidden">
          <DialogTitle className="sr-only">Menu navigasi</DialogTitle>
          {sidebar(() => setMobileOpen(false))}
        </DialogContent>
      </Dialog>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border bg-background/75 px-4 backdrop-blur-xl sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Buka menu"><Menu /></Button>
          <div className="flex-1" />
          <ThemeToggle />
          <NotificationBell allHref={notifHref} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-accent/60" aria-label="Menu akun">
                <Avatar name={user.fullName} src={user.avatarUrl} />
                <span className="hidden max-w-[10rem] truncate text-sm font-medium sm:block">{user.fullName}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="space-y-0.5"><span className="block truncate text-sm text-foreground">{user.fullName}</span><span className="block truncate font-normal">{user.email}</span></DropdownMenuLabel>
              <DropdownMenuSeparator />
              {area !== "customer" && <DropdownMenuItem asChild><Link to="/account"><User /> Dashboard pelanggan</Link></DropdownMenuItem>}
              {area !== "business" && user.hasBusiness && <DropdownMenuItem asChild><Link to="/business"><Store /> Dashboard bisnis</Link></DropdownMenuItem>}
              {area !== "admin" && user.isAdmin && <DropdownMenuItem asChild><Link to="/admin"><Shield /> Super Admin</Link></DropdownMenuItem>}
              <DropdownMenuItem asChild><Link to="/account/profile"><User /> Profil & keamanan</Link></DropdownMenuItem>
              <DropdownMenuSeparator />
              <Form method="post" action="/logout"><DropdownMenuItem asChild destructive><button type="submit" className="w-full"><LogOut /> Keluar</button></DropdownMenuItem></Form>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <div className={cn("h-0.5 w-full origin-left bg-gradient-brand transition-all duration-500", loading ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0")} aria-hidden />
        <main id="main" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>

      {/* upgrade v5: top progress bar halus */}
      <ProgressBar loading={loading} />

      {/* upgrade v5: mobile bottom nav (hanya tampil di sm ke bawah) */}
      <nav
        aria-label="Navigasi bawah (mobile)"
        className="mobile-bottom-nav lg:hidden"
      >
        {nav.slice(0, 5).map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              prefetch="intent"
              className={({ isActive }) =>
                cn(
                  "mobile-bottom-nav-item touch-target",
                  isActive && "is-active",
                )
              }
            >
              {Icon && <Icon className="size-5" aria-hidden />}
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
