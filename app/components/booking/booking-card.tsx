import { Link } from "@remix-run/react";
import { CalendarDays, MapPin } from "lucide-react";
import { Card } from "~/components/ui/card";
import { StatusBadge } from "~/components/shared/status-badge";
import { formatRupiah, formatTimeRange, formatDate } from "~/lib/utils/format";

export type BookingCardData = {
  id: string; reference: string; status: string; paymentStatus: string; startsAt: string; endsAt: string; timezone: string; totalAmount: number;
  business: { name: string }; branch: { name: string }; items: { name: string }[];
};

/** Kartu ringkas booking untuk daftar di dashboard pelanggan. */
export function BookingCard({ booking: b, to }: { booking: BookingCardData; to: string }) {
  return (
    <Link to={to} prefetch="intent" className="group block">
      <Card className="flex flex-col gap-3 p-4 transition-all group-hover:border-primary/50 sm:flex-row sm:items-center">
        <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/15 text-primary">
          <CalendarDays className="size-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2"><p className="truncate font-semibold">{b.items.map((i) => i.name).join(", ")}</p><StatusBadge kind="booking" value={b.status} /></div>
          <p className="text-sm text-muted-foreground">{b.business.name} · <span className="inline-flex items-center gap-0.5"><MapPin className="inline size-3" />{b.branch.name}</span></p>
          <p className="text-sm">{formatDate(b.startsAt, b.timezone)} · {formatTimeRange(b.startsAt, b.endsAt, b.timezone)}</p>
        </div>
        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end"><p className="font-semibold">{formatRupiah(b.totalAmount)}</p><StatusBadge kind="payment" value={b.paymentStatus} /></div>
      </Card>
    </Link>
  );
}
