import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { useLoaderData, useSearchParams } from "@remix-run/react";
import { AlertTriangle, Check, Download, Gem } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { ConfirmDialog } from "~/components/shared/form-dialog";
import { ActionForm, QuickAction, SubmitButton } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail, success } from "~/lib/validation/common";
import { cn } from "~/lib/utils/cn";
import { formatDate, formatRupiah } from "~/lib/utils/format";
import { LIMIT_LABEL } from "~/modules/subscriptions/plans";
import type { LimitKey } from "~/modules/subscriptions/plans";
import { cancelScheduledChange, getEffectivePlan, getUsage, listPlans, parseLimits, scheduleDowngrade, setCancelAtPeriodEnd } from "~/modules/subscriptions/subscriptions.server";
import { listSubscriptionInvoices, startSubscriptionCheckout, syncPendingSubscriptionPayments } from "~/modules/payments/payments.server";

export const meta: MetaFunction = () => [{ title: "Langganan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "subscription:manage");
  // Setelah kembali dari gateway, status bisa belum diperbarui webhook → sinkronkan.
  await syncPendingSubscriptionPayments(ctx.businessId);
  const [eff, plans, usage, invoices] = await Promise.all([getEffectivePlan(ctx.businessId), listPlans(), getUsage(ctx.businessId, ctx.timezone), listSubscriptionInvoices(ctx.businessId)]);
  const sub = eff.subscription;
  return json({
    timezone: ctx.timezone,
    current: { key: eff.plan.key, name: eff.plan.name, limits: eff.limits },
    sub: sub && { status: sub.status, cycle: sub.billingCycle, periodEnd: sub.currentPeriodEnd.toISOString(), trialEndsAt: sub.trialEndsAt?.toISOString() ?? null, cancelAtPeriodEnd: sub.cancelAtPeriodEnd, pendingPlan: sub.pending?.name ?? null, pendingKey: sub.pending?.key ?? null, planKey: sub.plan.key },
    usage,
    plans: plans.map((p) => ({ key: p.key, name: p.name, description: p.description, sortOrder: p.sortOrder, priceMonthly: p.priceMonthly, priceYearly: p.priceYearly, trialDays: p.trialDays, limits: parseLimits(p.limits), features: Array.isArray(p.features) ? (p.features as string[]) : [] })),
    currentOrder: plans.find((p) => p.key === eff.plan.key)?.sortOrder ?? 0,
    invoices: invoices.map((i) => ({ id: i.id, number: i.number, amount: i.amount, status: i.status, issuedAt: i.issuedAt.toISOString(), description: i.description })),
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("checkout"), plan: z.string().min(2).max(30), cycle: z.enum(["MONTHLY", "YEARLY"]) }),
  z.object({ intent: z.literal("downgrade"), plan: z.string().min(2).max(30) }),
  z.object({ intent: z.literal("cancel-change") }),
  z.object({ intent: z.literal("cancel-renewal") }),
  z.object({ intent: z.literal("resume-renewal") }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "subscription:manage");
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  const d = p.data;
  return safeAction(async () => {
    switch (d.intent) {
      case "checkout": {
        const { url } = await startSubscriptionCheckout({ businessId: ctx.businessId, businessName: ctx.businessName, user: { id: ctx.user.id, fullName: ctx.user.fullName, email: ctx.user.email, phone: ctx.user.phone } }, d.plan, d.cycle);
        if (!url) return fail("Gagal membuat sesi pembayaran.");
        return redirect(url);
      }
      case "downgrade": await scheduleDowngrade(ctx.businessId, d.plan, ctx.user.id); return success("Downgrade dijadwalkan di akhir periode berjalan.");
      case "cancel-change": await cancelScheduledChange(ctx.businessId); return success("Perubahan paket dibatalkan.");
      case "cancel-renewal": await setCancelAtPeriodEnd(ctx.businessId, true); return success("Langganan tidak akan diperpanjang otomatis.");
      case "resume-renewal": await setCancelAtPeriodEnd(ctx.businessId, false); return success("Perpanjangan dilanjutkan.");
    }
  });
}

export default function Subscription() {
  const d = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">(d.sub?.cycle ?? "MONTHLY");
  const keys = Object.keys(d.usage) as LimitKey[];
  const daysLeft = d.sub ? Math.ceil((new Date(d.sub.periodEnd).getTime() - Date.now()) / 86_400_000) : null;
  return (
    <>
      <PageHeader title="Langganan & Tagihan" description="Kelola paket, pemakaian, dan riwayat tagihan." />
      {params.get("status") === "finish" && <p role="status" className="mb-4 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">Terima kasih! Pembayaran sedang diverifikasi — paket akan aktif otomatis begitu pembayaran terkonfirmasi.</p>}

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle className="flex items-center gap-2"><Gem className="size-5 text-primary" /> Paket {d.current.name}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {d.sub ? (
              <>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">Status</span><StatusBadge kind="subscription" value={d.sub.status} /></div>
                {d.current.key !== "FREE" && <div className="flex items-center justify-between"><span className="text-muted-foreground">Siklus</span><span>{d.sub.cycle === "YEARLY" ? "Tahunan" : "Bulanan"}</span></div>}
                {d.current.key !== "FREE" && <div className="flex items-center justify-between"><span className="text-muted-foreground">{d.sub.status === "TRIALING" ? "Percobaan berakhir" : "Periode berakhir"}</span><span>{formatDate(d.sub.trialEndsAt && d.sub.status === "TRIALING" ? d.sub.trialEndsAt : d.sub.periodEnd, d.timezone)}{daysLeft != null && daysLeft >= 0 ? ` (${daysLeft} hari)` : ""}</span></div>}
                {d.sub.pendingPlan && <p className="rounded-lg bg-warning/10 p-3 text-warning"><AlertTriangle className="mr-1 inline size-4" /> Turun ke paket {d.sub.pendingPlan} pada akhir periode.</p>}
                {d.sub.cancelAtPeriodEnd && <p className="rounded-lg bg-warning/10 p-3 text-warning">Tidak diperpanjang otomatis — kembali ke paket Free setelah periode berakhir.</p>}
                <div className="flex flex-wrap gap-2 pt-2">
                  {d.sub.pendingPlan && <QuickAction intent="cancel-change" variant="outline">Batalkan perubahan</QuickAction>}
                  {d.current.key !== "FREE" && (d.sub.cancelAtPeriodEnd ? <QuickAction intent="resume-renewal" variant="outline">Lanjutkan perpanjangan</QuickAction> : <QuickAction intent="cancel-renewal" variant="ghost" confirm="Hentikan perpanjangan otomatis? Paket tetap aktif sampai akhir periode.">Berhenti berlangganan</QuickAction>)}
                </div>
              </>
            ) : <p className="text-muted-foreground">Belum ada langganan aktif.</p>}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Pemakaian</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {keys.map((k) => {
              const limit = d.current.limits[k];
              const pct = limit < 0 ? 0 : limit === 0 ? 100 : Math.min(100, (d.usage[k] / limit) * 100);
              return (
                <div key={k} className="space-y-1.5">
                  <div className="flex justify-between text-sm"><span className="capitalize">{LIMIT_LABEL[k]}</span><span className="text-muted-foreground">{d.usage[k]} / {limit < 0 ? "∞" : limit}</span></div>
                  <Progress value={pct} tone={pct >= 100 ? "danger" : pct >= 80 ? "warning" : "default"} />
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Pilih paket</h2>
        <div className="inline-flex rounded-xl border border-border bg-card p-1" role="group" aria-label="Siklus penagihan">
          {(["MONTHLY", "YEARLY"] as const).map((c) => <button key={c} type="button" onClick={() => setCycle(c)} aria-pressed={cycle === c} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", cycle === c ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{c === "MONTHLY" ? "Bulanan" : "Tahunan (hemat)"}</button>)}
        </div>
      </div>
      <div className="mb-8 grid gap-4 md:grid-cols-3">
        {d.plans.map((p) => {
          const isCurrent = p.key === d.current.key;
          const price = cycle === "YEARLY" ? p.priceYearly : p.priceMonthly;
          const isUpgrade = p.sortOrder > d.currentOrder;
          return (
            <Card key={p.key} className={cn("flex flex-col p-6", isCurrent && "border-primary shadow-glow")}>
              <div className="flex items-center justify-between"><h3 className="text-lg font-bold">{p.name}</h3>{isCurrent && <Badge>Paket Anda</Badge>}</div>
              <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
              <p className="mt-4 text-3xl font-extrabold">{price === 0 ? "Gratis" : formatRupiah(price)}<span className="text-sm font-normal text-muted-foreground">{price === 0 ? "" : cycle === "YEARLY" ? " /tahun" : " /bulan"}</span></p>
              <ul className="my-5 flex-1 space-y-2 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{f}</li>)}</ul>
              {isCurrent ? (
                d.current.key !== "FREE" ? <UpgradeButton plan={p.key} cycle={cycle} label={d.sub?.status === "TRIALING" ? "Bayar & aktifkan" : "Perpanjang sekarang"} outline /> : <Button disabled variant="outline">Paket saat ini</Button>
              ) : isUpgrade ? <UpgradeButton plan={p.key} cycle={cycle} label={`Upgrade ke ${p.name}`} />
                : <ConfirmDialog trigger={<Button variant="outline" className="w-full">Turun ke {p.name}</Button>} title={`Turun ke ${p.name}?`} description="Perubahan berlaku di akhir periode berjalan. Penggunaan Anda harus berada dalam batas paket tujuan." intent="downgrade" fields={{ plan: p.key }} confirmLabel="Jadwalkan downgrade" />}
            </Card>
          );
        })}
      </div>
      <p className="mb-8 text-xs text-muted-foreground">Upgrade berlaku segera setelah pembayaran terkonfirmasi, tanpa prorata — periode baru dihitung dari tanggal pembayaran.</p>

      <Card>
        <CardHeader><CardTitle>Riwayat tagihan</CardTitle></CardHeader>
        {d.invoices.length === 0 ? <p className="px-6 pb-6 text-sm text-muted-foreground">Belum ada tagihan.</p> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>No. Invoice</TH><TH>Tanggal</TH><TH>Keterangan</TH><TH className="text-right">Jumlah</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>{d.invoices.map((i) => (
              <TR key={i.id}><TD className="font-mono text-xs">{i.number}</TD><TD>{formatDate(i.issuedAt, d.timezone)}</TD><TD>{i.description ?? "Langganan"}</TD><TD className="text-right font-medium">{formatRupiah(i.amount)}</TD>
                <TD><Badge tone={i.status === "PAID" ? "success" : i.status === "ISSUED" ? "warning" : "muted"}>{i.status === "PAID" ? "Lunas" : i.status === "ISSUED" ? "Menunggu" : i.status === "VOID" ? "Batal" : "Dikembalikan"}</Badge></TD>
                <TD className="text-right"><a href={`/api/resources/invoice/${i.id}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost", size: "sm" })}><Download /> PDF</a></TD></TR>))}</TBody>
          </Table></div>
        )}
      </Card>
    </>
  );
}

function UpgradeButton({ plan, cycle, label, outline }: { plan: string; cycle: string; label: string; outline?: boolean }) {
  return (
    <ActionForm>
      <input type="hidden" name="intent" value="checkout" /><input type="hidden" name="plan" value={plan} /><input type="hidden" name="cycle" value={cycle} />
      <SubmitButton className="w-full" variant={outline ? "outline" : "default"}>{label}</SubmitButton>
    </ActionForm>
  );
}
