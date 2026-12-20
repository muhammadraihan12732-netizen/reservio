import { Link, useLocation } from "@remix-run/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { cn } from "~/lib/utils/cn";
import type { Pagination as P } from "~/types";

export function Pagination({ pagination }: { pagination: P }) {
  const { search, pathname } = useLocation();
  if (pagination.totalPages <= 1) return pagination.total > 0 ? <p className="px-4 py-3 text-xs text-muted-foreground">{pagination.total} data</p> : null;
  const href = (page: number) => {
    const p = new URLSearchParams(search);
    p.set("page", String(page));
    return `${pathname}?${p.toString()}`;
  };
  const { page, totalPages, total, pageSize } = pagination;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Halaman" className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
      <p className="text-xs text-muted-foreground">{from}–{to} dari {total}</p>
      <div className="flex items-center gap-1">
        <Link aria-label="Sebelumnya" aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : 0} to={href(Math.max(1, page - 1))} className={cn(buttonVariants({ variant: "outline", size: "sm" }), page <= 1 && "pointer-events-none opacity-40")}><ChevronLeft /></Link>
        <span className="px-2 text-xs font-medium">{page} / {totalPages}</span>
        <Link aria-label="Berikutnya" aria-disabled={page >= totalPages} tabIndex={page >= totalPages ? -1 : 0} to={href(Math.min(totalPages, page + 1))} className={cn(buttonVariants({ variant: "outline", size: "sm" }), page >= totalPages && "pointer-events-none opacity-40")}><ChevronRight /></Link>
      </div>
    </nav>
  );
}
