import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Bell, CalendarCheck, CheckCircle2, CreditCard, Search, Wallet } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { BookingCard } from "~/components/booking/booking-card";
import { EmptyState } from "~/components/shared/empty-state";
import { PageHeader } from "~/components/shared/page-header";
import { StatCard } from "~/components/shared/stat-card";
import { requireUser } from "~/lib/auth.server";
import { getCustomerOverview } from "~/modules/analytics/analytics.server";
import { formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Ringkasan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const o = await getCustomerOverview(user.id);
  return json({
    name: user.fullName.split(" ")[0],
    stats: { upcoming: o.upcoming, completed: o.completed, spent: o.spent, pendingPay: o.pendingPay, unread: o.unread },
    next: o.next.map((b) => ({ id: b.id, reference: b.reference, status: b.status, paymentStatus: b.paymentStatus, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), timezone: b.timezone, totalAmount: b.totalAmount, business: b.business, branch: b.branch, items: b.items })),
  });
}

export default function CustomerHome() {
  const { name, stats, next } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title={`Halo, ${name}!`} description="Ringkasan reservasi dan aktivitas Anda." actions={<Link to="/discover" className={buttonVariants()}><Search /> Cari layanan</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Booking mendatang" value={stats.upcoming} icon={CalendarCheck} />
        <StatCard label="Layanan selesai" value={stats.completed} icon={CheckCircle2} tone="success" />
        <StatCard label="Total pengeluaran" value={formatRupiah(stats.spent)} icon={Wallet} tone="info" />
        <StatCard label="Menunggu pembayaran" value={stats.pendingPay} icon={CreditCard} tone="warning" hint={stats.unread > 0 ? `${stats.unread} notifikasi baru` : undefined} />
      </div>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>Jadwal terdekat</CardTitle><Link to="/account/bookings" className="text-sm text-primary hover:underline">Lihat semua</Link></CardHeader>
        <CardContent className="space-y-3">
          {next.length === 0 ? <EmptyState icon={Bell} title="Belum ada jadwal" description="Temukan bisnis favorit Anda dan buat booking pertama." action={<Link to="/discover" className={buttonVariants({ size: "sm" })}>Jelajahi bisnis</Link>} /> : next.map((b) => <BookingCard key={b.id} booking={b} to={`/account/bookings/${b.id}`} />)}
        </CardContent>
      </Card>
    </>
  );
}
