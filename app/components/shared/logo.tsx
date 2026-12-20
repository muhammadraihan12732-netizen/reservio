import { Link } from "@remix-run/react";
import { cn } from "~/lib/utils/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex size-9 items-center justify-center rounded-xl bg-gradient-brand shadow-glow", className)} aria-hidden>
      <svg viewBox="0 0 64 64" className="size-5"><path d="M20 46V18h13a9 9 0 0 1 3 17.5L45 46h-7l-7-9h-5v9z M26 31h7a4 4 0 0 0 0-8h-7z" fill="#fff" fillRule="evenodd" /></svg>
    </span>
  );
}

export function Logo({ to = "/", className, collapsed }: { to?: string; className?: string; collapsed?: boolean }) {
  return (
    <Link to={to} className={cn("inline-flex items-center gap-2.5 font-bold tracking-tight", className)} aria-label="Reservio — beranda">
      <LogoMark />
      {!collapsed && <span className="text-gradient text-xl">Reservio</span>}
    </Link>
  );
}
