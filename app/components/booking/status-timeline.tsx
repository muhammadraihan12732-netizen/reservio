import { BOOKING_STATUS } from "~/lib/constants/enums";
import { formatDateTime } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";

export type TimelineItem = { id: string; toStatus: string; note: string | null; createdAt: string | Date };

/** Riwayat perubahan status booking (audit trail yang terlihat pengguna). */
export function StatusTimeline({ items, timezone }: { items: TimelineItem[]; timezone: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Belum ada riwayat.</p>;
  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {items.map((h, i) => {
        const meta = BOOKING_STATUS[h.toStatus];
        return (
          <li key={h.id} className="relative">
            <span className={cn("absolute -left-[26px] top-1 size-3 rounded-full border-2 border-background", i === items.length - 1 ? "bg-primary" : "bg-muted-foreground/50")} />
            <p className="text-sm font-medium">{meta?.label ?? h.toStatus}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(h.createdAt, timezone)}{h.note ? ` · ${h.note}` : ""}</p>
          </li>
        );
      })}
    </ol>
  );
}
