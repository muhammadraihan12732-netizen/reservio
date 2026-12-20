import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CalendarCheck, Clock, Star, Wallet } from "lucide-react";
import { AreaTrend, BarsChart, RingGauge } from "~/components/dashboard/charts";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { EmptyState } from "~/components/shared/empty-state";
import { PageHeader } from "~/components/shared/page-header";
import { StatCard } from "~/components/shared/stat-card";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { getBusinessOverview, getTodayOccupancy } from "~/modules/analytics/analytics.server";
import { formatRupiah, formatTime, formatDate, formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Dashboard Bisnis — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request);
  const onlyOwn = !ctx.can("booking:manage") && !ctx.can("analytics:read");
  const staffId = onlyOwn ? ctx.staffProfileId ?? "00000000-0000-0000-0000-000000000000" : null;
  const [o, occupancy] = await Promise.all([getBusinessOverview(ctx.businessId, ctx.timezone, staffId), onlyOwn ? Promise.resolve(0) : getTodayOccupancy(ctx.businessId, ctx.timezone)]);
  const showMoney = ctx.can("payment:read");
  return json({
    business: ctx.businessName, timezone: ctx.timezone, onlyOwn, showMoney, occupancy,
    stats: { today: o.todayCount, pending: o.pendingCount, revenue: showMoney ? o.revenueToday : null, rating: o.rating, ratingCount: o.ratingCount },
    week: o.week,
    today: o.todayList.map((b) => ({ id: b.id, startsAt: b.startsAt.toISOString(), status: b.status, customer: b.customer.name, services: b.items.map((i) => i.name).join(", "), staff: b.staff?.user.profile?.fullName ?? null })),
    upcoming: o.upcoming.map((b) => ({ id: b.id, startsAt: b.startsAt.toISOString(), status: b.status, customer: b.customer.name, services: b.items.map((i) => i.name).join(", ") })),
    payments: showMoney ? o.recentPayments.map((p) => ({ id: p.id, amount: p.amount, paidAt: (p.paidAt ?? p.createdAt).toISOString(), customer: p.booking?.customer.name ?? "-", bookingId: p.booking?.id ?? null })) : [],
  });
}

export default function BusinessHome() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title={`Ringkasan ${d.business}`} description={formatDate(new Date().toISOString(), d.timezone)} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Booking hari ini" value={d.stats.today} icon={CalendarCheck} />
        <StatCard label="Menunggu konfirmasi/bayar" value={d.stats.pending} icon={Clock} tone="warning" />
        {d.showMoney && <StatCard label="Pendapatan hari ini" value={formatRupiah(d.stats.revenue)} icon={Wallet} tone="success" />}
        <StatCard label="Rating" value={d.stats.ratingCount > 0 ? d.stats.rating.toFixed(1) : "—"} icon={Star} tone="info" hint={`${d.stats.ratingCount} ulasan`} />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        {d.showMoney ? (
          <Card className="xl:col-span-2"><CardHeader><CardTitle>Pendapatan 7 hari terakhir</CardTitle></CardHeader><CardContent><AreaTrend data={d.week} xKey="label" series={[{ key: "revenue", name: "Pendapatan" }]} money /></CardContent></Card>
        ) : (
          <Card className="xl:col-span-2"><CardHeader><CardTitle>Booking 7 hari terakhir</CardTitle></CardHeader><CardContent><BarsChart data={d.week} xKey="label" series={[{ key: "bookings", name: "Booking" }]} /></CardContent></Card>
        )}
        {!d.onlyOwn && <Card><CardHeader><CardTitle>Okupansi hari ini</CardTitle></CardHeader><CardContent className="flex justify-center"><RingGauge value={d.occupancy} label="terisi" /></CardContent></Card>}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Jadwal hari ini</CardTitle><Link to="/business/calendar" className="text-sm text-primary hover:underline">Kalender</Link></CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {d.today.length === 0 ? <EmptyState icon={CalendarCheck} title="Tidak ada jadwal hari ini" /> : d.today.map((b) => (
              <Link key={b.id} to={`/business/bookings/${b.id}`} className="flex items-center gap-3 px-6 py-3 transition-colors hover:bg-accent/40">
                <span className="w-14 shrink-0 rounded-lg bg-primary/15 py-1 text-center text-sm font-semibold text-primary">{formatTime(b.startsAt, d.timezone)}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{b.services}</p><p className="truncate text-xs text-muted-foreground">{b.customer}{b.staff ? ` · ${b.staff}` : ""}</p></div>
                <StatusBadge kind="booking" value={b.status} />
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>{d.showMoney ? "Pembayaran terbaru" : "Booking mendatang"}</CardTitle><Link to={d.showMoney ? "/business/payments" : "/business/bookings"} className="text-sm text-primary hover:underline">Lihat semua</Link></CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {d.showMoney ? (d.payments.length === 0 ? <EmptyState icon={Wallet} title="Belum ada pembayaran" /> : d.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-6 py-3 text-sm"><div><p className="font-medium">{p.customer}</p><p className="text-xs text-muted-foreground">{formatShortDate(p.paidAt, d.timezone)}</p></div><span className="font-semibold text-success">+ {formatRupiah(p.amount)}</span></div>
            ))) : (d.upcoming.length === 0 ? <EmptyState icon={CalendarCheck} title="Tidak ada booking mendatang" /> : d.upcoming.map((b) => (
              <Link key={b.id} to={`/business/bookings/${b.id}`} className="flex items-center justify-between px-6 py-3 text-sm hover:bg-accent/40"><div><p className="font-medium">{b.services}</p><p className="text-xs text-muted-foreground">{b.customer} · {formatShortDate(b.startsAt, d.timezone)} {formatTime(b.startsAt, d.timezone)}</p></div><StatusBadge kind="booking" value={b.status} /></Link>
            )))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
