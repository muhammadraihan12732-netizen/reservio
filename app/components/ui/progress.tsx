import { cn } from "~/lib/utils/cn";

export function Progress({ value, className, tone = "default" }: { value: number; className?: string; tone?: "default" | "warning" | "danger" }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className={cn("h-full rounded-full transition-all", tone === "danger" ? "bg-destructive" : tone === "warning" ? "bg-warning" : "bg-gradient-brand")} style={{ width: `${v}%` }} />
    </div>
  );
}
