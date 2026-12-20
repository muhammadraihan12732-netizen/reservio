import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Ban, CalendarCheck, Percent, Repeat, Star, TrendingUp, Users, Wallet } from "lucide-react";
import { AreaTrend, BarsChart, DonutChart, Heatmap } from "~/components/dashboard/charts";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { PageHeader } from "~/components/shared/page-header";
import { RangeFilter } from "~/components/shared/range-filter";
import { StatCard } from "~/components/shared/stat-card";
import { requireBusiness } from "~/lib/auth.server";
import { BOOKING_STATUS } from "~/lib/constants/enums";
import { formatNumber, formatRupiah } from "~/lib/utils/format";
import { getBusinessAnalytics, parseRange } from "~/modules/analytics/analytics.server";

export const meta: MetaFunction = () => [{ title: "Analitik — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "analytics:read");
  const sp = new URL(request.url).searchParams;
  const range = parseRange({ from: sp.get("from"), to: sp.get("to"), preset: sp.get("preset") }, ctx.timezone);
  const a = await getBusinessAnalytics(ctx.businessId, ctx.timezone, range);
  return json({ range: { fromDate: range.fromDate, toDate: range.toDate }, canExport: ctx.can("report:export"), ...a });
}

export default function Analytics() {
  const d = useLoaderData<typeof loader>();
  const s = d.summary;
  const statusData = d.statusBreakdown.map((x) => ({ name: BOOKING_STATUS[x.status]?.label ?? x.status, value: x.count }));
  return (
    <>
      <PageHeader title="Analitik Bisnis" description={`Periode ${d.range.fromDate} s/d ${d.range.toDate}`} actions={<RangeFilter fromDate={d.range.fromDate} toDate={d.range.toDate} />} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Pendapatan bersih" value={formatRupiah(s.revenueNet)} icon={Wallet} tone="success" hint={`Kotor ${formatRupiah(s.revenueGross)} · refund ${formatRupiah(s.refunded)}`} />
        <StatCard label="Total booking" value={formatNumber(s.total)} icon={CalendarCheck} hint={`${s.successful} selesai · ${s.upcoming} akan datang`} />
        <StatCard label="Rata-rata transaksi" value={formatRupiah(s.avgOrderValue)} icon={TrendingUp} tone="info" hint={`${s.paymentCount} pembayaran`} />
        <StatCard label="Rating" value={s.reviewCount ? `${s.avgRating.toFixed(1)} / 5` : "—"} icon={Star} tone="warning" hint={`${s.reviewCount} ulasan`} />
        <StatCard label="Tingkat pembatalan" value={`${s.cancellationRate}%`} icon={Percent} tone="danger" hint={`${s.cancelled} dibatalkan`} />
        <StatCard label="No-show" value={formatNumber(s.noShow)} icon={Ban} tone="danger" />
        <StatCard label="Pelanggan aktif" value={formatNumber(d.retention.activeCustomers)} icon={Users} hint={`${d.retention.newCustomers} baru`} />
        <StatCard label="Pelanggan kembali" value={`${d.retention.retentionRate}%`} icon={Repeat} tone="info" hint={`${d.retention.returning} pelanggan repeat`} />
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2"><CardHeader><CardTitle>Tren pendapatan</CardTitle></CardHeader><CardContent><AreaTrend data={d.revenueSeries} xKey="label" series={[{ key: "revenue", name: "Pendapatan bersih" }]} money /></CardContent></Card>
        <Card><CardHeader><CardTitle>Status booking</CardTitle></CardHeader><CardContent><DonutChart data={statusData} /></CardContent></Card>
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Jam tersibuk</CardTitle></CardHeader><CardContent><BarsChart data={d.popularHours} xKey="label" series={[{ key: "count", name: "Booking" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Layanan terpopuler</CardTitle></CardHeader><CardContent>
          {d.popularServices.length === 0 ? <EmptyState title="Belum ada data" /> : <BarsChart data={d.popularServices} xKey="name" layout="vertical" series={[{ key: "bookings", name: "Booking" }]} height={Math.max(220, d.popularServices.length * 40)} />}
        </CardContent></Card>
      </div>

      <Card className="mb-6"><CardHeader><CardTitle>Peta panas booking (hari × jam)</CardTitle></CardHeader><CardContent><Heatmap data={d.heatmap} /></CardContent></Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Performa staf</CardTitle></CardHeader>
          {d.staff.length === 0 ? <EmptyState title="Belum ada data staf" /> : (
            <div className="overflow-x-auto"><Table>
              <THead><TR><TH>Staf</TH><TH className="text-right">Booking</TH><TH className="text-right">Selesai</TH><TH className="text-right">No-show</TH><TH className="text-right">Pendapatan</TH><TH className="text-right">Rating</TH></TR></THead>
              <TBody>{d.staff.map((x) => <TR key={x.id}><TD className="font-medium">{x.name}</TD><TD className="text-right">{x.bookings}</TD><TD className="text-right">{x.completed}</TD><TD className="text-right">{x.noShow}</TD><TD className="text-right">{formatRupiah(x.revenue)}</TD><TD className="text-right">{x.rating ?? "—"}</TD></TR>)}</TBody>
            </Table></div>
          )}
        </Card>
        <Card><CardHeader><CardTitle>Performa cabang</CardTitle></CardHeader>
          {d.branches.length === 0 ? <EmptyState title="Belum ada data cabang" /> : (
            <div className="overflow-x-auto"><Table>
              <THead><TR><TH>Cabang</TH><TH className="text-right">Booking</TH><TH className="text-right">Selesai</TH><TH className="text-right">Batal</TH><TH className="text-right">Pendapatan</TH></TR></THead>
              <TBody>{d.branches.map((x) => <TR key={x.id}><TD className="font-medium">{x.name}</TD><TD className="text-right">{x.bookings}</TD><TD className="text-right">{x.completed}</TD><TD className="text-right">{x.cancelled}</TD><TD className="text-right">{formatRupiah(x.revenue)}</TD></TR>)}</TBody>
            </Table></div>
          )}
        </Card>
      </div>
    </>
  );
}
