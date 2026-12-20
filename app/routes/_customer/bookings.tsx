import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData, useSearchParams } from "@remix-run/react";
import { CalendarX2 } from "lucide-react";
import { BookingCard } from "~/components/booking/booking-card";
import { buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/shared/empty-state";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { requireUser } from "~/lib/auth.server";
import { zPage } from "~/lib/validation/common";
import { listCustomerBookings } from "~/modules/bookings/bookings.server";
import { pageMeta } from "~/lib/utils/pagination";
import { cn } from "~/lib/utils/cn";

export const meta: MetaFunction = () => [{ title: "Booking Saya — Reservio" }];
const TABS = [["upcoming", "Mendatang"], ["past", "Riwayat"], ["all", "Semua"]] as const;

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const sp = new URL(request.url).searchParams;
  const tab = TABS.some(([k]) => k === sp.get("tab")) ? sp.get("tab")! : "upcoming";
  const r = await listCustomerBookings(user.id, { tab, page: zPage.parse(sp.get("page") ?? 1) });
  return json({
    tab,
    pagination: pageMeta(r.page, r.pageSize, r.total),
    items: r.items.map((b) => ({ id: b.id, reference: b.reference, status: b.status, paymentStatus: b.paymentStatus, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), timezone: b.timezone, totalAmount: b.totalAmount, business: b.business, branch: b.branch, items: b.items })),
  });
}

export default function MyBookings() {
  const { items, tab, pagination } = useLoaderData<typeof loader>();
  const [, setParams] = useSearchParams();
  return (
    <>
      <PageHeader title="Booking Saya" description="Kelola semua reservasi Anda." actions={<Link to="/discover" className={buttonVariants({ size: "sm" })}>Booking baru</Link>} />
      <div className="mb-4 inline-flex rounded-xl border border-border bg-card/60 p-1" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })} className={cn("rounded-lg px-4 py-1.5 text-sm font-medium transition-colors", tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
      </div>
      {items.length === 0 ? <Card><EmptyState icon={CalendarX2} title="Tidak ada booking" description={tab === "upcoming" ? "Anda belum memiliki jadwal mendatang." : "Belum ada riwayat booking."} action={<Link to="/discover" className={buttonVariants({ size: "sm" })}>Cari layanan</Link>} /></Card> : <div className="space-y-3">{items.map((b) => <BookingCard key={b.id} booking={b} to={`/account/bookings/${b.id}`} />)}</div>}
      <div className="mt-4"><Pagination pagination={pagination} /></div>
    </>
  );
}
