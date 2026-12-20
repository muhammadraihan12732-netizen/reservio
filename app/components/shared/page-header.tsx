import type { ReactNode } from "react";
import { Link } from "@remix-run/react";
import { ChevronRight } from "lucide-react";
import { cn } from "~/lib/utils/cn";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ─── upgrade v5: PageHeaderAdvanced dengan breadcrumb + animasi ───

export type BreadcrumbItem = { label: string; href?: string };

/**
 * [EKSTENSI] PageHeaderAdvanced — semua fitur PageHeader lama +
 * breadcrumb navigasi, badge status, dan animasi fade-in.
 */
export function PageHeaderAdvanced({
  title,
  description,
  actions,
  breadcrumbs,
  badge,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "animate-fade-in mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        {/* Breadcrumb */}
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-1">
            {breadcrumbs.map((b, i) => (
              <span key={i} className="flex items-center gap-1 text-xs text-muted-foreground">
                {i > 0 && <ChevronRight className="size-3" aria-hidden />}
                {b.href ? (
                  <Link
                    to={b.href}
                    className="hover-underline hover:text-foreground transition-colors"
                  >
                    {b.label}
                  </Link>
                ) : (
                  <span className="text-foreground">{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
          {badge}
        </div>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
