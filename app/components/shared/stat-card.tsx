import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils/cn";

export type StatCardTone = "primary" | "success" | "warning" | "info" | "danger";

const TONE_ICON: Record<StatCardTone, string> = {
  primary: "bg-primary/15 text-primary",
  success:  "bg-success/15 text-success",
  warning:  "bg-warning/15 text-warning",
  info:     "bg-info/15 text-info",
  danger:   "bg-destructive/15 text-destructive",
};

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  tone = "primary",
  trend,
  loading = false,
  onClick,
  className,
}: {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  hint?: ReactNode;
  tone?: StatCardTone;
  /** Persentase perubahan: positif = naik (▲), negatif = turun (▼). */
  trend?: number;
  loading?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const isClickable = typeof onClick === "function";

  if (loading) {
    return (
      <Card className={cn("animate-fade-in p-5", className)}>
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="mt-4 h-7 w-32" />
        <Skeleton className="mt-2 h-3 w-20" />
      </Card>
    );
  }

  const trendPositive = trend !== undefined && trend >= 0;
  const trendLabel = trend !== undefined
    ? `${trendPositive ? "▲" : "▼"} ${Math.abs(trend).toFixed(1)}%`
    : null;

  return (
    <Card
      className={cn(
        "animate-fade-in p-5",
        isClickable && "card-hover cursor-pointer",
        className,
      )}
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={isClickable ? (e) => { if (e.key === "Enter" || e.key === " ") onClick(); } : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon && (
          <span className={cn("flex size-9 items-center justify-center rounded-xl", TONE_ICON[tone])}>
            <Icon className="size-[18px]" />
          </span>
        )}
      </div>

      <p className="mt-3 text-2xl font-bold tracking-tight">{value}</p>

      <div className="mt-1 flex items-center gap-2">
        {trendLabel && (
          <span
            className={cn(
              "text-xs font-medium",
              trendPositive ? "metric-up" : "metric-down",
            )}
            aria-label={`Tren: ${trendLabel}`}
          >
            {trendLabel}
          </span>
        )}
        {hint && (
          <p className={cn("text-xs text-muted-foreground", trendLabel && "before:mr-2 before:content-['·']")}>
            {hint}
          </p>
        )}
      </div>
    </Card>
  );
}
