import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Wallet } from "lucide-react";
import { Card } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireUser } from "~/lib/auth.server";
import { zPage } from "~/lib/validation/common";
import { listCustomerPayments } from "~/modules/payments/payments.server";
import { formatDateTime, formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Pembayaran — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const r = await listCustomerPayments(user.id, zPage.parse(new URL(request.url).searchParams.get("page") ?? 1));
  return json({
    timezone: user.timezone, pagination: r.pagination,
    items: r.items.map((p) => ({ id: p.id, orderId: p.providerOrderId, createdAt: p.createdAt.toISOString(), type: p.type, method: p.method, status: p.status, amount: p.amount, refunded: p.refunds.filter((x) => x.status === "PROCESSED").reduce((a, x) => a + x.amount, 0), booking: p.booking })),
  });
}

export default function CustomerPayments() {
  const { items, pagination, timezone } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Pembayaran" description="Riwayat transaksi untuk booking Anda." />
      <Card>
        {items.length === 0 ? <EmptyState icon={Wallet} title="Belum ada transaksi" description="Transaksi akan muncul setelah Anda membayar sebuah booking." /> : (
          <div className="overflow-x-auto">
            <Table>
              <THead><TR><TH>Tanggal</TH><TH>Booking</TH><TH>Tipe</TH><TH>Metode</TH><TH className="text-right">Jumlah</TH><TH>Status</TH></TR></THead>
              <TBody>
                {items.map((p) => (
                  <TR key={p.id}>
                    <TD className="whitespace-nowrap">{formatDateTime(p.createdAt, timezone)}</TD>
                    <TD>{p.booking ? <Link className="text-primary hover:underline" to={`/account/bookings/${p.booking.id}`}>{p.booking.reference}</Link> : "-"}<p className="text-xs text-muted-foreground">{p.booking?.business.name}</p></TD>
                    <TD>{p.type}</TD>
                    <TD>{p.method ?? "-"}</TD>
                    <TD className="text-right font-medium">{formatRupiah(p.amount)}{p.refunded > 0 && <p className="text-xs text-muted-foreground">refund {formatRupiah(p.refunded)}</p>}</TD>
                    <TD><StatusBadge kind="paymentRecord" value={p.status} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
        <Pagination pagination={pagination} />
      </Card>
    </>
  );
}
