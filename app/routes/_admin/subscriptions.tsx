import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Gem, Pencil } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Select } from "~/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { Field } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireSuperAdmin } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zCheckbox, zId, zPage, zRupiah } from "~/lib/validation/common";
import { adminSetSubscription, listPlansAdmin, listSubscriptions, updatePlan } from "~/modules/admin/admin.server";
import { parseLimits } from "~/modules/subscriptions/subscriptions.server";
import { LIMIT_LABEL } from "~/modules/subscriptions/plans";
import type { LimitKey } from "~/modules/subscriptions/plans";
import { formatDate, formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Langganan — Super Admin" }];

const LIMIT_KEYS = Object.keys(LIMIT_LABEL) as LimitKey[];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const [r, plans] = await Promise.all([
    listSubscriptions({ q: sp.get("q")?.trim().slice(0, 60) || undefined, status: sp.get("status") || undefined, plan: sp.get("plan") || undefined, page: zPage.parse(sp.get("page") ?? 1) }),
    listPlansAdmin(),
  ]);
  return json({
    pagination: r.pagination,
    plans: plans.map((p) => ({ key: p.key, name: p.name, priceMonthly: p.priceMonthly, priceYearly: p.priceYearly, trialDays: p.trialDays, isActive: p.isActive, limits: parseLimits(p.limits) })),
    items: r.items.map((s) => ({ id: s.id, businessId: s.business.id, business: s.business.name, owner: s.business.owner.email, plan: s.plan.name, status: s.status, cycle: s.billingCycle, periodEnd: s.currentPeriodEnd.toISOString(), cancelAtPeriodEnd: s.cancelAtPeriodEnd })),
  });
}

const limitFields = Object.fromEntries(LIMIT_KEYS.map((k) => [k, z.coerce.number().int().min(-1).max(1_000_000)])) as Record<LimitKey, z.ZodNumber>;
const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("set-subscription"), businessId: zId, plan: z.string().min(2).max(30), days: z.coerce.number().int().min(1).max(3650).default(30) }),
  z.object({ intent: z.literal("update-plan"), key: z.string().min(2).max(30), priceMonthly: zRupiah, priceYearly: zRupiah, trialDays: z.coerce.number().int().min(0).max(90), isActive: zCheckbox, ...limitFields }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const admin = await requireSuperAdmin(request);
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  const d = p.data;
  return safeAction(async () => {
    if (d.intent === "set-subscription") { await adminSetSubscription(admin.id, d.businessId, d.plan, d.days); return success("Paket bisnis diperbarui."); }
    const limits = Object.fromEntries(LIMIT_KEYS.map((k) => [k, d[k]])) as Record<LimitKey, number>;
    await updatePlan(admin.id, d.key, { priceMonthly: d.priceMonthly, priceYearly: d.priceYearly, trialDays: d.trialDays, isActive: d.isActive, limits });
    return success("Paket diperbarui.");
  });
}

export default function AdminSubscriptions() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Langganan & Paket" description="Kelola katalog paket dan langganan setiap bisnis." />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {d.plans.map((p) => (
          <Card key={p.key} className="p-5">
            <div className="flex items-start justify-between"><div><h3 className="flex items-center gap-2 font-bold"><Gem className="size-4 text-primary" /> {p.name}</h3><p className="mt-1 text-sm text-muted-foreground">{formatRupiah(p.priceMonthly)}/bln · {formatRupiah(p.priceYearly)}/thn</p></div>{!p.isActive && <Badge tone="muted">Nonaktif</Badge>}</div>
            <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground">{LIMIT_KEYS.map((k) => <li key={k}>{p.limits[k] < 0 ? "Tanpa batas" : p.limits[k]} {LIMIT_LABEL[k]}</li>)}<li>Percobaan {p.trialDays} hari</li></ul>
            <FormDialog wide trigger={<Button size="sm" variant="outline" className="mt-4"><Pencil /> Ubah</Button>} title={`Ubah paket ${p.name}`} description="Gunakan -1 untuk batas tanpa batas. Perubahan berlaku untuk seluruh bisnis dengan paket ini." intent="update-plan" fields={{ key: p.key }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Harga bulanan (Rp)" name="priceMonthly"><Input type="number" min={0} defaultValue={p.priceMonthly} required /></Field>
                <Field label="Harga tahunan (Rp)" name="priceYearly"><Input type="number" min={0} defaultValue={p.priceYearly} required /></Field>
                <Field label="Hari percobaan" name="trialDays"><Input type="number" min={0} max={90} defaultValue={p.trialDays} required /></Field>
                <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={p.isActive} /> Paket aktif</label></div>
                {LIMIT_KEYS.map((k) => <Field key={k} label={`Batas ${LIMIT_LABEL[k]}`} name={k}><Input type="number" min={-1} defaultValue={p.limits[k]} required /></Field>)}
              </div>
            </FormDialog>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>Langganan bisnis</CardTitle></CardHeader><CardContent className="p-0">
          <FilterBar placeholder="Cari nama bisnis…" filters={[
            { name: "status", label: "Semua status", options: [{ value: "TRIALING", label: "Percobaan" }, { value: "ACTIVE", label: "Aktif" }, { value: "PAST_DUE", label: "Jatuh tempo" }, { value: "CANCELLED", label: "Dibatalkan" }, { value: "EXPIRED", label: "Berakhir" }] },
            { name: "plan", label: "Semua paket", options: d.plans.map((p) => ({ value: p.key, label: p.name })) },
          ]} />
          {d.items.length === 0 ? <EmptyState title="Tidak ada langganan" /> : (
            <div className="overflow-x-auto"><Table>
              <THead><TR><TH>Bisnis</TH><TH>Paket</TH><TH>Siklus</TH><TH>Berakhir</TH><TH>Status</TH><TH /></TR></THead>
              <TBody>{d.items.map((s) => (
                <TR key={s.id}>
                  <TD className="font-medium">{s.business}<p className="text-xs font-normal text-muted-foreground">{s.owner}</p></TD>
                  <TD>{s.plan}</TD><TD>{s.cycle === "YEARLY" ? "Tahunan" : "Bulanan"}</TD>
                  <TD className="whitespace-nowrap">{formatDate(s.periodEnd)}{s.cancelAtPeriodEnd && <p className="text-xs text-warning">tidak diperpanjang</p>}</TD>
                  <TD><StatusBadge kind="subscription" value={s.status} /></TD>
                  <TD className="text-right">
                    <FormDialog trigger={<Button size="sm" variant="ghost">Atur paket</Button>} title={`Atur paket ${s.business}`} description="Mengaktifkan paket tanpa pembayaran (kompensasi, hadiah, atau penagihan di luar sistem). Tercatat di audit log." intent="set-subscription" fields={{ businessId: s.businessId }}>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Paket" name="plan"><Select defaultValue={d.plans.find((p) => p.name === s.plan)?.key}>{d.plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</Select></Field>
                        <Field label="Perpanjang (hari)" name="days"><Input type="number" min={1} max={3650} defaultValue={30} /></Field>
                      </div>
                    </FormDialog>
                  </TD>
                </TR>))}</TBody>
            </Table></div>
          )}
          <Pagination pagination={d.pagination} />
        </CardContent>
      </Card>
    </>
  );
}
