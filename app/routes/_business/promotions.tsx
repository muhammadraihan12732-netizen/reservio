import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "~/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { Field, QuickAction } from "~/components/shared/form";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId } from "~/lib/validation/common";
import { couponSchema, deleteCoupon, listCoupons, saveCoupon, toggleCoupon } from "~/modules/promotions/promotions.server";
import { formatRupiah, formatShortDate } from "~/lib/utils/format";
import { DateTime } from "luxon";

export const meta: MetaFunction = () => [{ title: "Promosi — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "promotion:manage");
  const list = await listCoupons(ctx.businessId);
  const ymd = (d: Date | null) => (d ? DateTime.fromJSDate(d).setZone(ctx.timezone).toISODate() : null);
  return json({
    timezone: ctx.timezone,
    items: list.map((c) => ({ id: c.id, code: c.code, description: c.description, type: c.type, value: c.value, maxDiscount: c.maxDiscount, minAmount: c.minAmount, maxRedemptions: c.maxRedemptions, perUserLimit: c.perUserLimit, redeemed: c.redeemedCount, validFrom: ymd(c.validFrom), validUntil: ymd(c.validUntil), validUntilIso: c.validUntil?.toISOString() ?? null, isActive: c.isActive })),
  });
}

const head = z.object({ intent: z.enum(["save", "toggle", "delete"]) }).passthrough();

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "promotion:manage");
  const raw = request.clone();
  const h = await parseForm(request, head);
  if (!h.ok) return json(h.error, { status: 400 });
  return safeAction(async () => {
    if (h.data.intent === "toggle") { await toggleCoupon(ctx.businessId, zId.parse(h.data.id), h.data.active === "1"); return success("Status kupon diperbarui."); }
    if (h.data.intent === "delete") { await deleteCoupon(ctx.businessId, ctx.user.id, zId.parse(h.data.id)); return success("Kupon dihapus."); }
    const p = await parseForm(raw, couponSchema);
    if (!p.ok) return p.error;
    await saveCoupon(ctx.businessId, ctx.user.id, p.data, ctx.timezone);
    return success("Kupon disimpan.");
  });
}

type C = ReturnType<typeof useLoaderData<typeof loader>>["items"][number];

function CouponFields({ c }: { c?: C }) {
  return (
    <div className="space-y-4">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kode kupon" name="code" required hint="Huruf besar/angka, 3–20 karakter"><Input defaultValue={c?.code} required className="uppercase" maxLength={20} /></Field>
        <Field label="Jenis" name="type"><Select defaultValue={c?.type ?? "PERCENT"}><option value="PERCENT">Persentase (%)</option><option value="FIXED">Nominal (Rp)</option></Select></Field>
        <Field label="Nilai" name="value" required><Input type="number" min={1} defaultValue={c?.value ?? 10} required /></Field>
        <Field label="Maks. potongan (Rp)" name="maxDiscount" hint="Untuk persentase"><Input type="number" min={0} defaultValue={c?.maxDiscount ?? ""} /></Field>
        <Field label="Min. belanja (Rp)" name="minAmount"><Input type="number" min={0} defaultValue={c?.minAmount ?? 0} /></Field>
        <Field label="Kuota total" name="maxRedemptions" hint="Kosong = tanpa batas"><Input type="number" min={1} defaultValue={c?.maxRedemptions ?? ""} /></Field>
        <Field label="Batas per pelanggan" name="perUserLimit"><Input type="number" min={1} defaultValue={c?.perUserLimit ?? 1} /></Field>
        <div />
        <Field label="Berlaku mulai" name="validFrom"><Input type="date" defaultValue={c?.validFrom ?? ""} /></Field>
        <Field label="Berlaku sampai" name="validUntil"><Input type="date" defaultValue={c?.validUntil ?? ""} /></Field>
      </div>
      <Field label="Deskripsi" name="description"><Textarea rows={2} maxLength={200} defaultValue={c?.description ?? ""} /></Field>
      <label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={c?.isActive ?? true} /> Aktif</label>
    </div>
  );
}

export default function Promotions() {
  const { items, timezone } = useLoaderData<typeof loader>();
  const now = Date.now();
  return (
    <>
      <PageHeader title="Promosi & Kupon" description="Buat kode diskon untuk menarik pelanggan." actions={<FormDialog wide trigger={<Button><Plus /> Kupon baru</Button>} title="Kupon baru" intent="save" submitLabel="Simpan kupon"><CouponFields /></FormDialog>} />
      <Card>
        {items.length === 0 ? <EmptyState icon={Ticket} title="Belum ada kupon" description="Buat kupon pertama untuk promosi Anda." /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>Kode</TH><TH>Diskon</TH><TH>Syarat</TH><TH>Pemakaian</TH><TH>Masa berlaku</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>{items.map((c) => {
              const expired = c.validUntilIso && new Date(c.validUntilIso).getTime() < now;
              const full = c.maxRedemptions != null && c.redeemed >= c.maxRedemptions;
              return (
                <TR key={c.id}>
                  <TD><span className="rounded-md bg-primary/10 px-2 py-1 font-mono text-xs font-bold text-primary">{c.code}</span>{c.description && <p className="mt-1 max-w-[200px] truncate text-xs text-muted-foreground">{c.description}</p>}</TD>
                  <TD className="font-medium">{c.type === "PERCENT" ? `${c.value}%` : formatRupiah(c.value)}{c.type === "PERCENT" && c.maxDiscount ? <p className="text-xs font-normal text-muted-foreground">maks {formatRupiah(c.maxDiscount)}</p> : null}</TD>
                  <TD className="text-xs text-muted-foreground">{c.minAmount > 0 ? `Min ${formatRupiah(c.minAmount)}` : "Tanpa minimum"}<br />{c.perUserLimit}× / pelanggan</TD>
                  <TD>{c.redeemed}{c.maxRedemptions != null ? ` / ${c.maxRedemptions}` : ""}</TD>
                  <TD className="whitespace-nowrap text-xs">{c.validFrom ? formatShortDate(c.validFrom, timezone) : "Sekarang"} – {c.validUntil ? formatShortDate(c.validUntil, timezone) : "Tanpa batas"}</TD>
                  <TD>{expired ? <Badge tone="muted">Kedaluwarsa</Badge> : full ? <Badge tone="warning">Kuota habis</Badge> : c.isActive ? <Badge tone="success">Aktif</Badge> : <Badge tone="muted">Nonaktif</Badge>}</TD>
                  <TD><div className="flex justify-end gap-1">
                    <QuickAction intent="toggle" fields={{ id: c.id, active: c.isActive ? "0" : "1" }} variant="ghost">{c.isActive ? "Nonaktifkan" : "Aktifkan"}</QuickAction>
                    <FormDialog wide trigger={<Button size="icon" variant="ghost" aria-label={`Ubah ${c.code}`}><Pencil /></Button>} title={`Ubah ${c.code}`} intent="save"><CouponFields c={c} /></FormDialog>
                    <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label={`Hapus ${c.code}`}><Trash2 /></Button>} title={`Hapus ${c.code}?`} description="Kupon yang pernah dipakai tidak dapat dihapus — nonaktifkan saja." intent="delete" fields={{ id: c.id }} confirmLabel="Hapus" />
                  </div></TD>
                </TR>
              );
            })}</TBody>
          </Table></div>
        )}
      </Card>
    </>
  );
}
