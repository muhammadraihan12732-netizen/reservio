import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CalendarClock, MailPlus, Pencil, Trash2, UserMinus, Users } from "lucide-react";
import { z } from "zod";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "~/components/ui/input";
import { EmptyState } from "~/components/shared/empty-state";
import { Field } from "~/components/shared/form";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId } from "~/lib/validation/common";
import { inviteSchema, staffUpdateSchema } from "~/modules/staff/staff.schema";
import { inviteStaff, listInvitations, listMembers, removeStaff, revokeInvitation, updateStaff } from "~/modules/staff/staff.server";
import { listStaff } from "~/modules/staff/staff.server";
import { listServices } from "~/modules/services/services.server";
import { listBranches } from "~/modules/branches/branches.server";
import { getEffectivePlan, getUsage } from "~/modules/subscriptions/subscriptions.server";
import { ROLE_LABEL } from "~/lib/constants/enums";
import { formatRelative } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Staf — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "staff:read");
  const manage = ctx.can("staff:manage");
  const [staff, members, invites, services, branches, eff, usage] = await Promise.all([
    listStaff(ctx.businessId), listMembers(ctx.businessId), manage ? listInvitations(ctx.businessId) : Promise.resolve([]), listServices(ctx.businessId), listBranches(ctx.businessId), getEffectivePlan(ctx.businessId), getUsage(ctx.businessId, ctx.timezone),
  ]);
  const roleByUser = new Map(members.map((m) => [m.userId, m.role.key]));
  return json({
    manage, isOwner: ctx.roleKey === "BUSINESS_OWNER", limit: { max: eff.limits.staff, used: usage.staff },
    staff: staff.map((s) => ({ id: s.id, userId: s.userId, name: s.user.profile?.fullName ?? s.user.email, email: s.user.email, avatarUrl: s.user.profile?.avatarUrl ?? null, title: s.title, bio: s.bio, color: s.color, isActive: s.isActive, branchId: s.branchId, branch: s.branch?.name ?? null, role: roleByUser.get(s.userId) ?? "STAFF", serviceIds: s.services.map((x) => x.serviceId), bookings: s._count.bookings, isSelf: s.userId === ctx.user.id })),
    invites: invites.map((i) => ({ id: i.id, email: i.email, role: i.role.key, expiresAt: i.expiresAt.toISOString() })),
    services: services.map((s) => ({ id: s.id, name: s.name })),
    branches: branches.map((b) => ({ id: b.id, name: b.name })),
  });
}

const schema = z.object({ intent: z.enum(["invite", "update", "remove", "revoke"]) }).passthrough();

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "staff:manage");
  const raw = request.clone();
  const head = await parseForm(request, schema);
  if (!head.ok) return json(head.error, { status: 400 });
  const actor = { businessId: ctx.businessId, businessName: ctx.businessName, actorId: ctx.user.id, actorName: ctx.user.fullName, actorRoleKey: ctx.roleKey };
  return safeAction(async () => {
    switch (head.data.intent) {
      case "invite": { const p = await parseForm(raw, inviteSchema); if (!p.ok) return p.error; await inviteStaff(actor, p.data, request); return success("Undangan dikirim."); }
      case "update": { const p = await parseForm(raw, staffUpdateSchema); if (!p.ok) return p.error; await updateStaff(actor, p.data); return success("Data staf diperbarui."); }
      case "remove": await removeStaff(actor, zId.parse(head.data.id)); return success("Staf dinonaktifkan dari bisnis.");
      default: await revokeInvitation(ctx.businessId, zId.parse(head.data.id)); return success("Undangan dicabut.");
    }
  });
}

type D = ReturnType<typeof useLoaderData<typeof loader>>;

function EditFields({ s, d }: { s: D["staff"][number]; d: D }) {
  const editableRole = d.isOwner && s.role !== "BUSINESS_OWNER" && !s.isSelf;
  return (
    <div className="space-y-4">
      <input type="hidden" name="id" value={s.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Jabatan" name="title"><Input defaultValue={s.title ?? ""} placeholder="Senior Stylist" /></Field>
        <Field label="Cabang utama" name="branchId"><Select defaultValue={s.branchId ?? ""}><option value="">Semua cabang</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        {editableRole && <Field label="Peran" name="roleKey"><Select defaultValue={s.role}><option value="STAFF">Staf</option><option value="MANAGER">Manajer</option><option value="BUSINESS_ADMIN">Admin</option></Select></Field>}
        <Field label="Warna kalender" name="color"><Input type="color" defaultValue={s.color} className="h-10 p-1" /></Field>
      </div>
      <Field label="Bio" name="bio"><Textarea rows={2} defaultValue={s.bio ?? ""} maxLength={500} /></Field>
      <fieldset className="space-y-2"><legend className="text-sm font-medium">Layanan yang dapat dikerjakan</legend><p className="text-xs text-muted-foreground">Tidak memilih = tidak ada layanan (staf tidak muncul di booking).</p>
        <div className="grid gap-2 sm:grid-cols-2">{d.services.map((sv) => <label key={sv.id} className="flex items-center gap-2 text-sm"><Checkbox name="serviceIds" value={sv.id} defaultChecked={s.serviceIds.includes(sv.id)} /> {sv.name}</label>)}</div></fieldset>
      <label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={s.isActive} /> Aktif (dapat dipesan)</label>
    </div>
  );
}

export default function StaffPage() {
  const d = useLoaderData<typeof loader>();
  const atLimit = d.limit.max !== -1 && d.limit.used >= d.limit.max;
  return (
    <>
      <PageHeader title="Staf & Tim" description={`${d.limit.used}${d.limit.max === -1 ? "" : ` / ${d.limit.max}`} staf terpakai (termasuk undangan tertunda)`}
        actions={d.manage && <>
          <Link to="/business/schedule" className="inline-flex h-10 items-center gap-2 rounded-lg border border-input px-4 text-sm font-medium hover:bg-accent"><CalendarClock className="size-4" /> Jadwal kerja</Link>
          <FormDialog trigger={<Button disabled={atLimit}><MailPlus /> Undang staf</Button>} title="Undang anggota tim" description="Undangan dikirim via email dan berlaku 7 hari." intent="invite" submitLabel="Kirim undangan">
            <Field label="Email" name="email" required><Input type="email" required /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Peran" name="roleKey"><Select defaultValue="STAFF"><option value="STAFF">Staf</option><option value="MANAGER">Manajer</option>{d.isOwner && <option value="BUSINESS_ADMIN">Admin</option>}</Select></Field>
              <Field label="Cabang" name="branchId"><Select defaultValue=""><option value="">Semua cabang</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            </div>
            <Field label="Jabatan" name="title"><Input placeholder="Mis. Terapis" /></Field>
          </FormDialog>
        </>} />
      {atLimit && <p className="mb-4 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">Batas staf paket Anda tercapai. Upgrade paket untuk menambah staf.</p>}
      {d.staff.length === 0 ? <Card><EmptyState icon={Users} title="Belum ada staf" /></Card> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {d.staff.map((s) => (
            <Card key={s.id} className="space-y-3 p-5">
              <div className="flex items-start gap-3">
                <span className="relative"><Avatar name={s.name} src={s.avatarUrl} className="size-12" /><span className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-background" style={{ background: s.color }} aria-hidden /></span>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.name}</p><p className="truncate text-xs text-muted-foreground">{s.title ?? s.email}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5"><Badge tone={s.role === "BUSINESS_OWNER" ? "default" : "muted"}>{ROLE_LABEL[s.role] ?? s.role}</Badge>{!s.isActive && <Badge tone="muted">Nonaktif</Badge>}</div></div>
              </div>
              <p className="text-xs text-muted-foreground">{s.branch ?? "Semua cabang"} · {s.serviceIds.length} layanan · {s.bookings} booking</p>
              {d.manage && (
                <div className="flex gap-2">
                  <FormDialog wide trigger={<Button size="sm" variant="outline"><Pencil /> Ubah</Button>} title={`Ubah ${s.name}`} intent="update"><EditFields s={s} d={d} /></FormDialog>
                  {s.role !== "BUSINESS_OWNER" && !s.isSelf && <ConfirmDialog trigger={<Button size="sm" variant="ghost" className="text-destructive"><UserMinus /> Keluarkan</Button>} title={`Keluarkan ${s.name}?`} description="Akses ke bisnis dicabut. Riwayat booking tetap tersimpan. Gagal jika masih ada booking aktif." intent="remove" fields={{ id: s.id }} confirmLabel="Keluarkan" />}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {d.manage && d.invites.length > 0 && (
        <Card className="mt-6"><CardHeader><CardTitle>Undangan tertunda</CardTitle></CardHeader><CardContent className="divide-y divide-border">
          {d.invites.map((i) => <div key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><div><p className="font-medium">{i.email}</p><p className="text-xs text-muted-foreground">{ROLE_LABEL[i.role] ?? i.role} · berakhir {formatRelative(i.expiresAt)}</p></div>
            <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label="Cabut undangan"><Trash2 /></Button>} title="Cabut undangan?" description={`Tautan undangan untuk ${i.email} tidak akan berlaku lagi.`} intent="revoke" fields={{ id: i.id }} confirmLabel="Cabut" /></div>)}
        </CardContent></Card>
      )}
    </>
  );
}
