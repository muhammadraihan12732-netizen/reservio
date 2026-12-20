import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Download, FileText } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { requireUser } from "~/lib/auth.server";
import { zPage } from "~/lib/validation/common";
import { listCustomerInvoices } from "~/modules/payments/payments.server";
import { formatRupiah, formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Invoice — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const r = await listCustomerInvoices(user.id, zPage.parse(new URL(request.url).searchParams.get("page") ?? 1));
  return json({ timezone: user.timezone, pagination: r.pagination, items: r.items.map((i) => ({ id: i.id, number: i.number, issuedAt: i.issuedAt.toISOString(), total: i.amount, business: i.business.name, booking: i.booking?.reference ?? "-" })) });
}

export default function CustomerInvoices() {
  const { items, pagination, timezone } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Invoice" description="Unduh bukti pembayaran booking Anda (PDF)." />
      <Card>
        {items.length === 0 ? <EmptyState icon={FileText} title="Belum ada invoice" description="Invoice dibuat otomatis setelah pembayaran berhasil." /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>No. invoice</TH><TH>Tanggal</TH><TH>Bisnis</TH><TH>Booking</TH><TH className="text-right">Total</TH><TH /></TR></THead>
            <TBody>{items.map((i) => (
              <TR key={i.id}><TD className="font-mono text-xs">{i.number}</TD><TD>{formatShortDate(i.issuedAt, timezone)}</TD><TD>{i.business}</TD><TD>{i.booking}</TD><TD className="text-right font-medium">{formatRupiah(i.total)}</TD>
                <TD className="text-right"><a href={`/api/resources/invoice/${i.id}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><Download /> PDF</a></TD></TR>
            ))}</TBody>
          </Table></div>
        )}
        <Pagination pagination={pagination} />
      </Card>
    </>
  );
}
