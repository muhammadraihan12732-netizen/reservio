import { Check } from "lucide-react";
import { cn } from "~/lib/utils/cn";

/** Indikator langkah (Pilih → Bayar → Selesai). `current` berbasis 0. */
export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Langkah pemesanan">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2 last:flex-none" aria-current={active ? "step" : undefined}>
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-success text-success-foreground" : active ? "bg-primary text-primary-foreground shadow-glow" : "bg-muted text-muted-foreground")}>
              {done ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={cn("hidden text-sm sm:inline", active ? "font-semibold" : "text-muted-foreground")}>{label}</span>
            {i < steps.length - 1 && <span className={cn("h-px flex-1", done ? "bg-success" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}
