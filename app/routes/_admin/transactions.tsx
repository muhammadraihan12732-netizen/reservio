import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Wallet } from "lucide-react";
import { Card } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatCard } from "~/components/shared/stat-card";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireSuperAdmin } from "~/lib/auth.server";
import { PAYMENT_RECORD_STATUS } from "~/lib/constants/enums";
import { zPage } from "~/lib/validation/common";
import { listGlobalTransactions } from "~/modules/admin/admin.server";
import { formatDateTime, formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Transaksi — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const r = await listGlobalTransactions({ q: sp.get("q")?.trim().slice(0, 60) || undefined, status: sp.get("status") || undefined, type: sp.get("type") || undefined, page: zPage.parse(sp.get("page") ?? 1) });
  return json({
    pagination: r.pagination, paidTotal: r.paidTotal,
    items: r.items.map((p) => ({ id: p.id, at: p.createdAt.toISOString(), orderId: p.providerOrderId, business: p.business.name, reference: p.booking?.reference ?? null, type: p.type, provider: p.provider, method: p.method, amount: p.amount, status: p.status })),
  });
}

export default function AdminTransactions() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Transaksi Global" description="Seluruh pembayaran booking dan langganan lintas bisnis." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3"><StatCard label="Total lunas (sesuai filter)" value={formatRupiah(d.paidTotal)} icon={Wallet} tone="success" /></div>
      <Card>
        <FilterBar placeholder="Cari order ID atau bisnis…" filters={[
          { name: "status", label: "Semua status", options: Object.entries(PAYMENT_RECORD_STATUS).map(([value, v]) => ({ value, label: v.label })) },
          { name: "type", label: "Semua tipe", options: [{ value: "FULL", label: "Lunas" }, { value: "DEPOSIT", label: "Deposit" }, { value: "BALANCE", label: "Pelunasan" }, { value: "SUBSCRIPTION", label: "Langganan" }] },
        ]} />
        {d.items.length === 0 ? <EmptyState icon={Wallet} title="Belum ada transaksi" /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>Waktu</TH><TH>Order</TH><TH>Bisnis</TH><TH>Tipe</TH><TH>Penyedia</TH><TH className="text-right">Jumlah</TH><TH>Status</TH></TR></THead>
            <TBody>{d.items.map((p) => (
              <TR key={p.id}><TD className="whitespace-nowrap">{formatDateTime(p.at)}</TD><TD className="font-mono text-xs">{p.orderId}</TD><TD>{p.business}{p.reference && <p className="text-xs text-muted-foreground">{p.reference}</p>}</TD>
                <TD>{p.type}</TD><TD>{p.provider}{p.method ? ` · ${p.method}` : ""}</TD><TD className="text-right font-medium">{formatRupiah(p.amount)}</TD><TD><StatusBadge kind="paymentRecord" value={p.status} /></TD></TR>))}</TBody>
          </Table></div>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
