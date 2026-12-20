import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CalendarCheck, MessageSquareWarning, RotateCcw, Store, Users, Wallet } from "lucide-react";
import { AreaTrend, BarsChart, DonutChart } from "~/components/dashboard/charts";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { PageHeader } from "~/components/shared/page-header";
import { StatCard } from "~/components/shared/stat-card";
import { requireSuperAdmin } from "~/lib/auth.server";
import { BOOKING_STATUS } from "~/lib/constants/enums";
import { formatNumber, formatRupiah } from "~/lib/utils/format";
import { getPlatformAnalytics, parseRange } from "~/modules/analytics/analytics.server";
import { db } from "~/lib/db.server";

export const meta: MetaFunction = () => [{ title: "Super Admin — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const range = parseRange({ preset: "30d" }, "Asia/Jakarta");
  const [a, reported] = await Promise.all([getPlatformAnalytics(range), db.review.count({ where: { reportedAt: { not: null } } })]);
  return json({ ...a, reported });
}

export default function AdminHome() {
  const d = useLoaderData<typeof loader>();
  const t = d.totals;
  return (
    <>
      <PageHeader title="Ringkasan Platform" description="Kondisi seluruh bisnis dan pengguna Reservio dalam 30 hari terakhir." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Bisnis terdaftar" value={formatNumber(t.businesses)} icon={Store} />
        <StatCard label="Pengguna" value={formatNumber(t.users)} icon={Users} tone="info" hint={`${t.activeSessions} sesi aktif`} />
        <StatCard label="Booking (30 hari)" value={formatNumber(t.bookings)} icon={CalendarCheck} tone="success" />
        <StatCard label="GMV (30 hari)" value={formatRupiah(t.gmv)} icon={Wallet} tone="success" hint="Total pembayaran booking diterima" />
        <StatCard label="Pendapatan langganan" value={formatRupiah(t.subscriptionRevenue)} icon={Wallet} tone="warning" hint={`${t.subscriptionPayments} pembayaran`} />
        <Link to="/admin/reviews"><StatCard label="Perlu perhatian" value={`${t.pendingRefunds} refund · ${d.reported} ulasan`} icon={d.reported ? MessageSquareWarning : RotateCcw} tone="danger" hint="Refund tertunda & ulasan dilaporkan" /></Link>
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2"><CardHeader><CardTitle>Pendaftaran baru</CardTitle></CardHeader><CardContent><AreaTrend data={d.signups} xKey="date" series={[{ key: "users", name: "Pengguna" }, { key: "businesses", name: "Bisnis" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Distribusi paket</CardTitle></CardHeader><CardContent><DonutChart data={d.planDistribution.map((p) => ({ name: p.plan, value: p.count }))} /></CardContent></Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Bisnis teratas (pendapatan)</CardTitle></CardHeader><CardContent>
          {d.topBusinesses.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada data.</p> : <BarsChart data={d.topBusinesses} xKey="name" layout="vertical" money series={[{ key: "revenue", name: "Pendapatan" }]} height={Math.max(220, d.topBusinesses.length * 40)} />}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Status booking</CardTitle></CardHeader><CardContent><DonutChart data={d.statusBreakdown.map((s) => ({ name: BOOKING_STATUS[s.status]?.label ?? s.status, value: s.count }))} /></CardContent></Card>
      </div>
    </>
  );
}
