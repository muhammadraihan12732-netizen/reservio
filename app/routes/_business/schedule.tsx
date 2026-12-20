import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSearchParams } from "@remix-run/react";
import { DateTime } from "luxon";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Select } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { EmptyState } from "~/components/shared/empty-state";
import { ActionForm, Field, SubmitButton } from "~/components/shared/form";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail, success, zId } from "~/lib/validation/common";
import { blockSchema, scheduleSchema } from "~/modules/staff/staff.schema";
import { createBlock, getStaffSchedules, listBlocked, parseScheduleForm, saveStaffSchedule } from "~/modules/schedules/schedules.server";
import { removeBlocked } from "~/modules/businesses/businesses.server";
import { listStaff } from "~/modules/staff/staff.server";
import { listBranches } from "~/modules/branches/branches.server";
import { listResources } from "~/modules/services/services.server";
import { DAY_NAMES, formatDateTime } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Jadwal Kerja — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "schedule:read");
  const manage = ctx.can("schedule:manage") || ctx.can("staff:manage");
  const [staff, branches, resources, blocked] = await Promise.all([listStaff(ctx.businessId), listBranches(ctx.businessId), listResources(ctx.businessId), listBlocked(ctx.businessId)]);
  const own = !ctx.can("staff:manage");
  const visible = staff.filter((s) => s.isActive && (!own || s.id === ctx.staffProfileId));
  const selected = visible.find((s) => s.id === new URL(request.url).searchParams.get("staff")) ?? visible[0] ?? null;
  const schedules = selected ? await getStaffSchedules(ctx.businessId, selected.id) : [];
  return json({
    timezone: ctx.timezone, manage, own,
    staff: visible.map((s) => ({ id: s.id, name: s.user.profile?.fullName ?? s.user.email })),
    selectedId: selected?.id ?? null,
    schedule: schedules.map((s) => ({ day: s.dayOfWeek, start: s.startTime, end: s.endTime, bstart: s.breakStart, bend: s.breakEnd, branchId: s.branchId })),
    branches: branches.map((b) => ({ id: b.id, name: b.name })),
    resources: resources.filter((r) => r.isActive).map((r) => ({ id: r.id, name: r.name })),
    blocked: blocked.filter((b) => !own || b.staffId === ctx.staffProfileId).map((b) => ({ id: b.id, type: b.type, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), reason: b.reason, staff: b.staff?.user.profile?.fullName ?? null, branch: b.branch?.name ?? null, resource: b.resource?.name ?? null })),
  });
}

const head = z.object({ intent: z.enum(["save-schedule", "block", "remove-block"]) }).passthrough();
const local = (v: string, tz: string) => DateTime.fromISO(v, { zone: tz }).toJSDate();

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "schedule:read");
  const raw = request.clone();
  const h = await parseForm(request, head);
  if (!h.ok) return json(h.error, { status: 400 });
  const forbid = () => { throw new Response("Anda tidak memiliki izin untuk tindakan ini.", { status: 403 }); };
  return safeAction(async () => {
    if (h.data.intent === "save-schedule") {
      if (!ctx.can("staff:manage")) forbid();
      const p = await parseForm(raw, scheduleSchema);
      if (!p.ok) return p.error;
      await saveStaffSchedule(ctx.businessId, ctx.user.id, p.data.staffId, p.data.branchId, parseScheduleForm(p.raw));
      return success("Jadwal kerja disimpan.");
    }
    if (!ctx.can("schedule:manage")) forbid();
    if (h.data.intent === "remove-block") { await removeBlocked(ctx.businessId, zId.parse(h.data.id), ctx.user.id); return success("Blok waktu dihapus."); }
    const p = await parseForm(raw, blockSchema);
    if (!p.ok) return p.error;
    const startsAt = local(p.data.startsAt, ctx.timezone), endsAt = local(p.data.endsAt, ctx.timezone);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return fail("Format tanggal/jam tidak valid.");
    const res = await createBlock(ctx.businessId, ctx.user.id, { ...p.data, startsAt, endsAt });
    return success(res.conflicts > 0 ? `Tersimpan. Perhatian: ada ${res.conflicts} booking aktif yang bertabrakan — hubungi pelanggan atau ubah jadwalnya.` : "Blok waktu disimpan.");
  });
}

export default function Schedule() {
  const d = useLoaderData<typeof loader>();
  const [, setParams] = useSearchParams();
  const byDay = new Map(d.schedule.map((s) => [s.day, s]));
  const defaultBranch = d.schedule[0]?.branchId ?? "";
  return (
    <>
      <PageHeader title="Jadwal Kerja & Cuti" description="Atur jam kerja mingguan staf, istirahat, cuti, dan blok waktu." />
      <Tabs defaultValue="weekly">
        <TabsList><TabsTrigger value="weekly">Jadwal mingguan</TabsTrigger><TabsTrigger value="blocks">Cuti & blok waktu ({d.blocked.length})</TabsTrigger></TabsList>
        <TabsContent value="weekly">
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3"><CardTitle>Jam kerja staf</CardTitle>
              {d.staff.length > 1 && <div className="w-56"><Select aria-label="Pilih staf" value={d.selectedId ?? ""} onChange={(e) => setParams({ staff: e.target.value })}>{d.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>}</CardHeader>
            <CardContent>
              {!d.selectedId ? <EmptyState title="Belum ada staf" description="Undang atau aktifkan staf terlebih dahulu." /> : (
                <ActionForm key={d.selectedId} className="space-y-4">
                  <input type="hidden" name="intent" value="save-schedule" />
                  <input type="hidden" name="staffId" value={d.selectedId} />
                  <p className="text-xs text-muted-foreground">Staf tanpa jadwal mengikuti jam operasional cabang. Kosongkan istirahat bila tidak ada.</p>
                  {d.branches.length > 1 && <Field label="Berlaku di cabang" name="branchId"><Select defaultValue={defaultBranch}><option value="">Semua cabang</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
                  <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2">Hari</th><th className="pb-2">Mulai</th><th className="pb-2">Selesai</th><th className="pb-2">Istirahat</th><th className="pb-2">Libur</th></tr></thead><tbody>
                    {[1, 2, 3, 4, 5, 6, 0].map((day) => { const s = byDay.get(day); const off = d.schedule.length > 0 && !s; return (
                      <tr key={day} className="border-t border-border/50"><td className="py-2 font-medium">{DAY_NAMES[day]}</td>
                        <td className="py-2 pr-2"><Input type="time" name={`start_${day}`} defaultValue={s?.start ?? "09:00"} aria-label={`Mulai ${DAY_NAMES[day]}`} /></td>
                        <td className="py-2 pr-2"><Input type="time" name={`end_${day}`} defaultValue={s?.end ?? "17:00"} aria-label={`Selesai ${DAY_NAMES[day]}`} /></td>
                        <td className="py-2 pr-2"><div className="flex items-center gap-1"><Input type="time" name={`bstart_${day}`} defaultValue={s?.bstart ?? ""} aria-label={`Mulai istirahat ${DAY_NAMES[day]}`} /><span>–</span><Input type="time" name={`bend_${day}`} defaultValue={s?.bend ?? ""} aria-label={`Selesai istirahat ${DAY_NAMES[day]}`} /></div></td>
                        <td className="py-2"><Checkbox name={`off_${day}`} defaultChecked={off || (d.schedule.length === 0 && day === 0)} aria-label={`Libur ${DAY_NAMES[day]}`} /></td></tr>); })}
                  </tbody></table></div>
                  {d.own ? <p className="text-xs text-muted-foreground">Hubungi manajer untuk mengubah jadwal Anda.</p> : <SubmitButton>Simpan jadwal</SubmitButton>}
                </ActionForm>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="blocks">
          <Card>
            <CardHeader className="flex-row items-center justify-between"><div><CardTitle>Cuti & blok waktu</CardTitle><p className="text-xs text-muted-foreground">Waktu {d.timezone}. Slot pada rentang ini tidak dapat dipesan.</p></div>
              {d.manage && <FormDialog trigger={<Button size="sm"><Plus /> Tambah</Button>} title="Tambah cuti / blok waktu" intent="block" submitLabel="Simpan">
                <Field label="Jenis" name="type"><Select defaultValue="LEAVE"><option value="LEAVE">Cuti staf</option><option value="BLOCK">Blok waktu (rapat, perawatan, dll.)</option></Select></Field>
                <div className="grid gap-4 sm:grid-cols-2"><Field label="Staf" name="staffId" hint="Wajib untuk cuti"><Select defaultValue=""><option value="">— Tidak ada —</option>{d.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
                  <Field label="Cabang" name="branchId"><Select defaultValue=""><option value="">Semua</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field></div>
                {d.resources.length > 0 && <Field label="Resource (opsional)" name="resourceId"><Select defaultValue=""><option value="">—</option>{d.resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>}
                <div className="grid gap-4 sm:grid-cols-2"><Field label="Mulai" name="startsAt" required><Input type="datetime-local" required /></Field><Field label="Selesai" name="endsAt" required><Input type="datetime-local" required /></Field></div>
                <Field label="Alasan" name="reason"><Input maxLength={200} /></Field>
              </FormDialog>}</CardHeader>
            <CardContent>{d.blocked.length === 0 ? <EmptyState icon={CalendarOff} title="Tidak ada cuti atau blok waktu" /> : <ul className="divide-y divide-border">{d.blocked.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-3 text-sm"><div className="space-y-0.5"><p className="flex items-center gap-2 font-medium"><Badge tone={b.type === "LEAVE" ? "info" : "warning"}>{b.type === "LEAVE" ? "Cuti" : "Blok"}</Badge>{b.staff ?? b.resource ?? b.branch ?? "Seluruh bisnis"}</p><p className="text-xs text-muted-foreground">{formatDateTime(b.startsAt, d.timezone)} → {formatDateTime(b.endsAt, d.timezone)}{b.reason ? ` · ${b.reason}` : ""}</p></div>
                {d.manage && <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label="Hapus"><Trash2 /></Button>} title="Hapus blok waktu?" description="Slot pada rentang ini kembali tersedia." intent="remove-block" fields={{ id: b.id }} confirmLabel="Hapus" />}</li>))}</ul>}</CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
