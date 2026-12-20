import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { CalendarOff, Clock, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Select } from "~/components/ui/input";
import { EmptyState } from "~/components/shared/empty-state";
import { Field } from "~/components/shared/form";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId } from "~/lib/validation/common";
import { branchSchema, hoursSchema } from "~/modules/branches/branches.schema";
import { createBranch, deleteBranch, listBranches, saveHours, updateBranch } from "~/modules/branches/branches.server";
import { addHoliday, listHolidays, removeBlocked } from "~/modules/businesses/businesses.server";
import { holidaySchema } from "~/modules/businesses/businesses.schema";
import { getEffectivePlan, getUsage } from "~/modules/subscriptions/subscriptions.server";
import { DAY_NAMES, formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Cabang — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "branch:manage");
  const [branches, holidays, eff, usage] = await Promise.all([listBranches(ctx.businessId), listHolidays(ctx.businessId), getEffectivePlan(ctx.businessId), getUsage(ctx.businessId, ctx.timezone)]);
  return json({
    timezone: ctx.timezone, limit: { max: eff.limits.branches, used: usage.branches },
    branches: branches.map((b) => ({ id: b.id, name: b.name, address: b.address, city: b.city, phone: b.phone, timezone: b.timezone, isActive: b.isActive, isMain: b.isMain, resources: b._count.resources, bookings: b._count.bookings, hours: b.hours.map((h) => ({ day: h.dayOfWeek, open: h.openTime, close: h.closeTime, closed: h.isClosed })) })),
    holidays: holidays.map((h) => ({ id: h.id, startsAt: h.startsAt.toISOString(), endsAt: h.endsAt.toISOString(), reason: h.reason, branch: h.branch?.name ?? null })),
  });
}

const intents = z.object({ intent: z.enum(["save", "delete", "hours", "holiday-add", "holiday-remove"]) }).passthrough();

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "branch:manage");
  const raw = request.clone();
  const head = await parseForm(request, intents);
  if (!head.ok) return json(head.error, { status: 400 });
  const intent = head.data.intent;
  return safeAction(async () => {
    switch (intent) {
      case "save": {
        const p = await parseForm(raw, branchSchema);
        if (!p.ok) return p.error;
        const { id, ...input } = p.data;
        if (id) await updateBranch(ctx.businessId, ctx.user.id, id, input); else await createBranch(ctx.businessId, ctx.user.id, input);
        return success("Cabang disimpan.");
      }
      case "delete": { const id = zId.parse(head.data.id); await deleteBranch(ctx.businessId, ctx.user.id, id); return success("Cabang dihapus."); }
      case "hours": {
        const p = await parseForm(raw, hoursSchema);
        if (!p.ok) return p.error;
        await saveHours(ctx.businessId, ctx.user.id, p.data.branchId, p.raw);
        return success("Jam operasional disimpan.");
      }
      case "holiday-add": {
        const p = await parseForm(raw, holidaySchema);
        if (!p.ok) return p.error;
        await addHoliday(ctx.businessId, ctx.user.id, ctx.timezone, p.data);
        return success("Hari libur ditambahkan.");
      }
      default: { const id = zId.parse(head.data.id); await removeBlocked(ctx.businessId, id, ctx.user.id); return success("Hari libur dihapus."); }
    }
  });
}

type D = ReturnType<typeof useLoaderData<typeof loader>>;
type Br = D["branches"][number];

function BranchFields({ b }: { b?: Br }) {
  return (
    <div className="space-y-4">
      {b && <input type="hidden" name="id" value={b.id} />}
      <Field label="Nama cabang" name="name" required><Input defaultValue={b?.name} required /></Field>
      <Field label="Alamat" name="address"><Input defaultValue={b?.address ?? ""} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kota" name="city"><Input defaultValue={b?.city ?? ""} /></Field>
        <Field label="Telepon" name="phone"><Input type="tel" defaultValue={b?.phone ?? ""} /></Field>
        <Field label="Zona waktu" name="timezone"><Select defaultValue={b?.timezone ?? "Asia/Jakarta"}><option value="Asia/Jakarta">WIB (Jakarta)</option><option value="Asia/Makassar">WITA (Makassar)</option><option value="Asia/Jayapura">WIT (Jayapura)</option></Select></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={b?.isActive ?? true} /> Aktif (menerima booking)</label>
    </div>
  );
}

function HoursFields({ b }: { b: Br }) {
  return (
    <div className="space-y-2">
      <input type="hidden" name="branchId" value={b.id} />
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = b.hours.find((x) => x.day === d);
        return (
          <div key={d} className="grid grid-cols-[80px_1fr_1fr_auto] items-center gap-2 text-sm">
            <span className="font-medium">{DAY_NAMES[d]}</span>
            <Input type="time" name={`open_${d}`} defaultValue={h?.open ?? "09:00"} aria-label={`Buka ${DAY_NAMES[d]}`} />
            <Input type="time" name={`close_${d}`} defaultValue={h?.close ?? "17:00"} aria-label={`Tutup ${DAY_NAMES[d]}`} />
            <label className="flex items-center gap-1.5 text-xs"><Checkbox name={`closed_${d}`} defaultChecked={h?.closed ?? false} /> Tutup</label>
          </div>
        );
      })}
    </div>
  );
}

export default function Branches() {
  const d = useLoaderData<typeof loader>();
  const atLimit = d.limit.max !== -1 && d.limit.used >= d.limit.max;
  return (
    <>
      <PageHeader title="Cabang & Jam Operasional" description={`${d.limit.used}${d.limit.max === -1 ? "" : ` / ${d.limit.max}`} cabang terpakai`}
        actions={<FormDialog trigger={<Button disabled={atLimit}><Plus /> Tambah cabang</Button>} title="Cabang baru" intent="save" submitLabel="Simpan cabang"><BranchFields /></FormDialog>} />
      {atLimit && <p className="mb-4 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">Batas cabang paket Anda tercapai. Upgrade paket untuk menambah cabang.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {d.branches.map((b) => (
          <Card key={b.id}>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1"><CardTitle className="flex flex-wrap items-center gap-2"><MapPin className="size-4 text-primary" />{b.name}{b.isMain && <Badge>Utama</Badge>}{!b.isActive && <Badge tone="muted">Nonaktif</Badge>}</CardTitle><p className="text-sm text-muted-foreground">{[b.address, b.city].filter(Boolean).join(", ") || "Alamat belum diisi"}</p></div>
              <div className="flex gap-1">
                <FormDialog trigger={<Button size="icon" variant="ghost" aria-label={`Ubah ${b.name}`}><Pencil /></Button>} title={`Ubah ${b.name}`} intent="save"><BranchFields b={b} /></FormDialog>
                {!b.isMain && <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label={`Hapus ${b.name}`}><Trash2 /></Button>} title={`Hapus ${b.name}?`} description="Cabang tidak dapat dihapus jika masih ada booking aktif." intent="delete" fields={{ id: b.id }} confirmLabel="Hapus" />}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <table className="w-full text-sm"><tbody>{[1, 2, 3, 4, 5, 6, 0].map((day) => { const h = b.hours.find((x) => x.day === day); return <tr key={day} className="border-b border-border/50 last:border-0"><td className="py-1.5 text-muted-foreground">{DAY_NAMES[day]}</td><td className="py-1.5 text-right">{!h || h.closed ? <span className="text-muted-foreground">Tutup</span> : `${h.open} – ${h.close}`}</td></tr>; })}</tbody></table>
              <FormDialog trigger={<Button size="sm" variant="outline"><Clock /> Atur jam operasional</Button>} title={`Jam operasional — ${b.name}`} intent="hours" submitLabel="Simpan jam"><HoursFields b={b} /></FormDialog>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between"><div><CardTitle>Hari libur & tutup khusus</CardTitle><p className="text-xs text-muted-foreground">Slot pada tanggal ini otomatis tidak tersedia.</p></div>
          <FormDialog trigger={<Button size="sm"><Plus /> Tambah libur</Button>} title="Tambah hari libur" intent="holiday-add" submitLabel="Simpan">
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Tanggal mulai" name="date" required><Input type="date" required /></Field><Field label="Tanggal akhir" name="endDate" hint="Kosongkan untuk 1 hari"><Input type="date" /></Field></div>
            <Field label="Berlaku di" name="branchId"><Select defaultValue=""><option value="">Semua cabang</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            <Field label="Keterangan" name="reason"><Input placeholder="Mis. Hari Raya" maxLength={120} /></Field>
          </FormDialog></CardHeader>
        <CardContent>{d.holidays.length === 0 ? <EmptyState icon={CalendarOff} title="Belum ada hari libur" /> : <ul className="divide-y divide-border">{d.holidays.map((h) => (
          <li key={h.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><div><p className="font-medium">{formatShortDate(h.startsAt, d.timezone)}{formatShortDate(h.startsAt, d.timezone) !== formatShortDate(new Date(new Date(h.endsAt).getTime() - 1000).toISOString(), d.timezone) ? ` – ${formatShortDate(new Date(new Date(h.endsAt).getTime() - 1000).toISOString(), d.timezone)}` : ""}</p><p className="text-xs text-muted-foreground">{h.reason ?? "Tutup"} · {h.branch ?? "Semua cabang"}</p></div>
            <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label="Hapus libur"><Trash2 /></Button>} title="Hapus hari libur?" description="Slot pada tanggal ini kembali tersedia." intent="holiday-remove" fields={{ id: h.id }} confirmLabel="Hapus" /></li>))}</ul>}</CardContent>
      </Card>
    </>
  );
}
