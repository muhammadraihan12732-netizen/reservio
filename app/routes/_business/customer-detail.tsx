import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Ban, ChevronLeft, Mail, Pencil, Phone, ShieldCheck, StickyNote, Trash2 } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input, Textarea } from "~/components/ui/input";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { EmptyState } from "~/components/shared/empty-state";
import { Field } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { StatCard } from "~/components/shared/stat-card";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { emptyToUndefined, success, zEmail, zId, zName, zOptionalPhone } from "~/lib/validation/common";
import { addNote, CustomerError, deleteNote, getCustomerDetail, segmentOf, setBlacklist, updateCustomer } from "~/modules/customers/customers.server";
import { SEGMENT_LABEL } from "~/lib/constants/customers";
import { formatDate, formatRelative, formatRupiah, formatTime } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Detail Pelanggan — Reservio" }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "customer:read");
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Pelanggan tidak ditemukan.", { status: 404 });
  let c;
  try { c = await getCustomerDetail(ctx.businessId, id.data); } catch (e) { if (e instanceof CustomerError) throw new Response(e.message, { status: 404 }); throw e; }
  return json({
    timezone: ctx.timezone, canManage: ctx.can("customer:manage"), segment: segmentOf(c),
    customer: { id: c.id, name: c.name, email: c.email, phone: c.phone, tags: c.tags, isBlacklisted: c.isBlacklisted, blacklistReason: c.blacklistReason, loyaltyPoints: c.loyaltyPoints, totalBookings: c.totalBookings, completed: c.completedBookings, cancelled: c.cancelledBookings, noShow: c.noShowCount, spent: c.totalSpent, createdAt: c.createdAt.toISOString() },
    notes: c.customerNotes.map((n) => ({ id: n.id, body: n.body, createdAt: n.createdAt.toISOString(), author: n.author?.profile?.fullName ?? "Staf" })),
    bookings: c.bookings.map((b) => ({ id: b.id, reference: b.reference, startsAt: b.startsAt.toISOString(), status: b.status, services: b.items.map((i) => i.name).join(", "), branch: b.branch.name, total: b.totalAmount })),
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("update"), name: zName, email: z.preprocess(emptyToUndefined, zEmail.optional()), phone: zOptionalPhone, tags: z.string().default("") }),
  z.object({ intent: z.literal("note"), body: z.string().trim().min(1, "Catatan kosong").max(1000) }),
  z.object({ intent: z.literal("delete-note"), noteId: zId }),
  z.object({ intent: z.literal("blacklist"), reason: z.string().trim().max(200).optional() }),
  z.object({ intent: z.literal("unblacklist") }),
]);

export async function action({ request, params }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "customer:manage");
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Pelanggan tidak ditemukan.", { status: 404 });
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  const d = p.data;
  return safeAction(async () => {
    switch (d.intent) {
      case "update": await updateCustomer(ctx.businessId, ctx.user.id, id.data, { name: d.name, email: d.email, phone: d.phone, tags: d.tags.split(",") }); return success("Data pelanggan diperbarui.");
      case "note": await addNote(ctx.businessId, ctx.user.id, id.data, d.body); return success("Catatan ditambahkan.");
      case "delete-note": await deleteNote(ctx.businessId, d.noteId); return success("Catatan dihapus.");
      case "blacklist": await setBlacklist(ctx.businessId, ctx.user.id, id.data, true, d.reason); return success("Pelanggan di-blacklist. Mereka tidak dapat membuat booking baru.");
      case "unblacklist": await setBlacklist(ctx.businessId, ctx.user.id, id.data, false); return success("Blacklist dicabut.");
    }
  });
}

const TONE = { new: "info", regular: "muted", vip: "default", inactive: "warning", blacklisted: "danger" } as const;

export default function CustomerDetail() {
  const { customer: c, notes, bookings, segment, canManage, timezone } = useLoaderData<typeof loader>();
  return (
    <>
      <Link to="/business/customers" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" /> Semua pelanggan</Link>
      <PageHeader title={c.name} description={<span className="flex flex-wrap items-center gap-2"><Badge tone={TONE[segment]}>{SEGMENT_LABEL[segment]}</Badge>{c.tags.map((t) => <Badge key={t} tone="muted">{t}</Badge>)}<span className="text-xs">Sejak {formatDate(c.createdAt, timezone)}</span></span>}
        actions={canManage && <>
          <FormDialog trigger={<Button variant="outline"><Pencil /> Ubah</Button>} title="Ubah pelanggan" intent="update">
            <Field label="Nama" name="name"><Input defaultValue={c.name} required /></Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Email" name="email"><Input type="email" defaultValue={c.email ?? ""} /></Field><Field label="Telepon" name="phone"><Input defaultValue={c.phone ?? ""} /></Field></div>
            <Field label="Tag" name="tags" hint="Pisahkan dengan koma. Mis. vip, alergi, langganan"><Input defaultValue={c.tags.join(", ")} /></Field>
          </FormDialog>
          {c.isBlacklisted
            ? <ConfirmDialog trigger={<Button variant="outline"><ShieldCheck /> Cabut blacklist</Button>} title="Cabut blacklist?" description="Pelanggan dapat membuat booking kembali." intent="unblacklist" confirmLabel="Cabut" />
            : <FormDialog trigger={<Button variant="outline" className="text-destructive"><Ban /> Blacklist</Button>} title="Blacklist pelanggan" description="Pelanggan tidak dapat membuat booking baru di bisnis Anda." intent="blacklist" submitLabel="Blacklist" destructive><Field label="Alasan" name="reason"><Input maxLength={200} /></Field></FormDialog>}
        </>} />
      {c.isBlacklisted && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Di-blacklist: {c.blacklistReason}</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total booking" value={c.totalBookings} hint={`${c.completed} selesai · ${c.cancelled} batal · ${c.noShow} tidak hadir`} />
        <StatCard label="Total belanja" value={formatRupiah(c.spent)} tone="success" />
        <StatCard label="Poin loyalitas" value={c.loyaltyPoints} tone="info" />
        <Card className="space-y-2 p-5 text-sm"><p className="text-muted-foreground">Kontak</p>{c.email && <p className="flex items-center gap-2"><Mail className="size-4 text-primary" />{c.email}</p>}{c.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-primary" />{c.phone}</p>}{!c.email && !c.phone && <p>—</p>}</Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card><CardHeader><CardTitle>Riwayat booking</CardTitle></CardHeader><CardContent className="p-0">
          {bookings.length === 0 ? <EmptyState title="Belum ada booking" /> : <ul className="divide-y divide-border">{bookings.map((b) => (
            <li key={b.id}><Link to={`/business/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-6 py-3 transition-colors hover:bg-accent/40"><div className="min-w-0"><p className="truncate text-sm font-medium">{b.services}</p><p className="text-xs text-muted-foreground">{formatDate(b.startsAt, timezone)} {formatTime(b.startsAt, timezone)} · {b.branch}</p></div><div className="flex shrink-0 items-center gap-3"><span className="text-sm font-medium">{formatRupiah(b.total)}</span><StatusBadge kind="booking" value={b.status} /></div></Link></li>))}</ul>}
        </CardContent></Card>
        <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Catatan</CardTitle>
          {canManage && <FormDialog trigger={<Button size="sm"><StickyNote /> Tambah</Button>} title="Catatan baru" intent="note" submitLabel="Simpan"><Field label="Catatan" name="body"><Textarea rows={4} maxLength={1000} required /></Field></FormDialog>}</CardHeader>
          <CardContent>{notes.length === 0 ? <EmptyState icon={StickyNote} title="Belum ada catatan" /> : <ul className="space-y-3">{notes.map((n) => (
            <li key={n.id} className="rounded-xl bg-muted/40 p-3 text-sm"><p className="whitespace-pre-line">{n.body}</p><div className="mt-2 flex items-center justify-between text-xs text-muted-foreground"><span>{n.author} · {formatRelative(n.createdAt)}</span>
              {canManage && <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label="Hapus catatan"><Trash2 className="size-3.5" /></Button>} title="Hapus catatan?" intent="delete-note" fields={{ noteId: n.id }} confirmLabel="Hapus" />}</div></li>))}</ul>}</CardContent></Card>
      </div>
    </>
  );
}
