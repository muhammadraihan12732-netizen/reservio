import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { CalendarCheck, Store, Users, Wallet } from "lucide-react";
import { AreaTrend, BarsChart, DonutChart } from "~/components/dashboard/charts";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { PageHeader } from "~/components/shared/page-header";
import { RangeFilter } from "~/components/shared/range-filter";
import { StatCard } from "~/components/shared/stat-card";
import { requireSuperAdmin } from "~/lib/auth.server";
import { BOOKING_STATUS } from "~/lib/constants/enums";
import { formatNumber, formatRupiah } from "~/lib/utils/format";
import { getPlatformAnalytics, parseRange } from "~/modules/analytics/analytics.server";

export const meta: MetaFunction = () => [{ title: "Analitik — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const range = parseRange({ from: sp.get("from"), to: sp.get("to"), preset: sp.get("preset") }, "Asia/Jakarta");
  return json({ range: { fromDate: range.fromDate, toDate: range.toDate }, ...(await getPlatformAnalytics(range)) });
}

export default function AdminAnalytics() {
  const d = useLoaderData<typeof loader>();
  const t = d.totals;
  return (
    <>
      <PageHeader title="Analitik Platform" description={`Periode ${d.range.fromDate} s/d ${d.range.toDate} (WIB)`} actions={<RangeFilter fromDate={d.range.fromDate} toDate={d.range.toDate} />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="GMV" value={formatRupiah(t.gmv)} icon={Wallet} tone="success" />
        <StatCard label="Pendapatan langganan" value={formatRupiah(t.subscriptionRevenue)} icon={Wallet} tone="warning" hint={`${t.subscriptionPayments} pembayaran`} />
        <StatCard label="Booking baru" value={formatNumber(t.bookings)} icon={CalendarCheck} />
        <StatCard label="Total bisnis / pengguna" value={`${formatNumber(t.businesses)} / ${formatNumber(t.users)}`} icon={t.businesses > t.users ? Store : Users} tone="info" />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2"><CardHeader><CardTitle>Pendaftaran</CardTitle></CardHeader><CardContent><AreaTrend data={d.signups} xKey="date" series={[{ key: "users", name: "Pengguna" }, { key: "businesses", name: "Bisnis" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Distribusi paket</CardTitle></CardHeader><CardContent><DonutChart data={d.planDistribution.map((p) => ({ name: p.plan, value: p.count }))} /></CardContent></Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Status booking</CardTitle></CardHeader><CardContent><BarsChart data={d.statusBreakdown.map((s) => ({ name: BOOKING_STATUS[s.status]?.label ?? s.status, jumlah: s.count }))} xKey="name" series={[{ key: "jumlah", name: "Booking" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Bisnis teratas</CardTitle></CardHeader>
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>#</TH><TH>Bisnis</TH><TH className="text-right">Booking</TH><TH className="text-right">Pendapatan</TH></TR></THead>
            <TBody>{d.topBusinesses.map((b, i) => <TR key={b.id}><TD>{i + 1}</TD><TD className="font-medium">{b.name}</TD><TD className="text-right">{b.bookings}</TD><TD className="text-right">{formatRupiah(b.revenue)}</TD></TR>)}</TBody>
          </Table></div>
        </Card>
      </div>
    </>
  );
}
