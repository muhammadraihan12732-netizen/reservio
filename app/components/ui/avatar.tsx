import { initials } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";

export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return src ? (
    <img src={src} alt={name} loading="lazy" className={cn("size-9 shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span aria-label={name} className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-brand text-xs font-semibold text-white", className)}>
      {initials(name) || "?"}
    </span>
  );
}
