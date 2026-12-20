import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Download, RotateCcw, Wallet } from "lucide-react";
import { z } from "zod";
import { buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatCard } from "~/components/shared/stat-card";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zPage } from "~/lib/validation/common";
import { PAYMENT_RECORD_STATUS } from "~/lib/constants/enums";
import { listBusinessPayments } from "~/modules/payments/payments.server";
import { listRefunds, markRefundProcessedManually, retryRefund } from "~/modules/payments/refunds.server";
import { formatDateTime, formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Pembayaran — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "payment:read");
  const sp = new URL(request.url).searchParams;
  const [r, refunds] = await Promise.all([
    listBusinessPayments(ctx.businessId, { status: sp.get("status") || undefined, type: sp.get("type") || undefined, q: sp.get("q")?.trim().slice(0, 60) || undefined, page: zPage.parse(sp.get("page") ?? 1) }),
    listRefunds(ctx.businessId, sp.get("refund") || undefined),
  ]);
  return json({
    timezone: ctx.timezone, canRefund: ctx.can("refund:manage"), canExport: ctx.can("report:export"), pagination: r.pagination, totalPaid: r.totalPaid, totalRefunded: r.totalRefunded,
    items: r.items.map((p) => ({ id: p.id, orderId: p.providerOrderId, createdAt: p.createdAt.toISOString(), type: p.type, method: p.method, provider: p.provider, status: p.status, amount: p.amount, booking: p.booking && { id: p.booking.id, reference: p.booking.reference, customer: p.booking.customer.name } })),
    refunds: refunds.map((x) => ({ id: x.id, createdAt: x.createdAt.toISOString(), amount: x.amount, status: x.status, reason: x.reason, provider: x.payment?.provider ?? "-", booking: { id: x.booking.id, reference: x.booking.reference, customer: x.booking.customer.name } })),
  });
}

const schema = z.object({ intent: z.enum(["retry-refund", "mark-refund"]), id: zId });

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "refund:manage");
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  return safeAction(async () => {
    if (p.data.intent === "retry-refund") { await retryRefund(ctx.businessId, ctx.user.id, p.data.id); return success("Refund dicoba ulang."); }
    await markRefundProcessedManually(ctx.businessId, ctx.user.id, p.data.id);
    return success("Refund ditandai selesai (diproses manual).");
  });
}

export default function Payments() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Pembayaran & Refund" description="Seluruh transaksi booking dan pengembalian dana."
        actions={d.canExport && <a href="/api/resources/export?type=payments&format=xlsx&preset=30d" className={buttonVariants({ variant: "outline" })}><Download /> Ekspor 30 hari</a>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Total diterima" value={formatRupiah(d.totalPaid)} icon={Wallet} tone="success" />
        <StatCard label="Total refund" value={formatRupiah(d.totalRefunded)} icon={RotateCcw} tone="warning" />
        <StatCard label="Bersih" value={formatRupiah(d.totalPaid - d.totalRefunded)} icon={Wallet} />
      </div>
      <Tabs defaultValue="payments">
        <TabsList><TabsTrigger value="payments">Transaksi</TabsTrigger><TabsTrigger value="refunds">Refund ({d.refunds.length})</TabsTrigger></TabsList>
        <TabsContent value="payments">
          <Card>
            <FilterBar placeholder="Cari order ID, booking, pelanggan…" filters={[
              { name: "status", label: "Semua status", options: Object.entries(PAYMENT_RECORD_STATUS).map(([value, v]) => ({ value, label: v.label })) },
              { name: "type", label: "Semua tipe", options: [{ value: "FULL", label: "Lunas" }, { value: "DEPOSIT", label: "Deposit" }, { value: "BALANCE", label: "Pelunasan" }] },
            ]} />
            {d.items.length === 0 ? <EmptyState icon={Wallet} title="Belum ada transaksi" /> : (
              <div className="overflow-x-auto"><Table>
                <THead><TR><TH>Tanggal</TH><TH>Order</TH><TH>Booking</TH><TH>Tipe</TH><TH>Metode</TH><TH className="text-right">Jumlah</TH><TH>Status</TH></TR></THead>
                <TBody>{d.items.map((p) => (
                  <TR key={p.id}><TD className="whitespace-nowrap">{formatDateTime(p.createdAt, d.timezone)}</TD><TD className="font-mono text-xs">{p.orderId}</TD>
                    <TD>{p.booking ? <Link className="text-primary hover:underline" to={`/business/bookings/${p.booking.id}`}>{p.booking.reference}</Link> : "—"}<p className="text-xs text-muted-foreground">{p.booking?.customer}</p></TD>
                    <TD>{p.type}</TD><TD>{p.provider}{p.method ? ` · ${p.method}` : ""}</TD><TD className="text-right font-medium">{formatRupiah(p.amount)}</TD><TD><StatusBadge kind="paymentRecord" value={p.status} /></TD></TR>))}</TBody>
              </Table></div>
            )}
            <Pagination pagination={d.pagination} />
          </Card>
        </TabsContent>
        <TabsContent value="refunds">
          <Card>
            {d.refunds.length === 0 ? <EmptyState icon={RotateCcw} title="Belum ada refund" /> : (
              <div className="overflow-x-auto"><Table>
                <THead><TR><TH>Tanggal</TH><TH>Booking</TH><TH>Alasan</TH><TH className="text-right">Jumlah</TH><TH>Status</TH><TH /></TR></THead>
                <TBody>{d.refunds.map((x) => (
                  <TR key={x.id}><TD className="whitespace-nowrap">{formatDateTime(x.createdAt, d.timezone)}</TD>
                    <TD><Link className="text-primary hover:underline" to={`/business/bookings/${x.booking.id}`}>{x.booking.reference}</Link><p className="text-xs text-muted-foreground">{x.booking.customer}</p></TD>
                    <TD className="max-w-[240px] truncate">{x.reason ?? "—"}</TD><TD className="text-right font-medium">{formatRupiah(x.amount)}</TD><TD><StatusBadge kind="refund" value={x.status} /></TD>
                    <TD className="text-right">{d.canRefund && x.status !== "PROCESSED" && <div className="flex justify-end gap-1"><QuickAction intent="retry-refund" fields={{ id: x.id }} variant="outline">Coba lagi</QuickAction><QuickAction intent="mark-refund" fields={{ id: x.id }} variant="ghost" confirm="Tandai sudah dikembalikan secara manual (mis. transfer bank)?">Tandai selesai</QuickAction></div>}</TD></TR>))}</TBody>
              </Table></div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
