import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Boxes, ImagePlus, Pencil, Plus, Scissors, Tag, Trash2 } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { Field } from "~/components/shared/form";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId } from "~/lib/validation/common";
import { serviceCategorySchema, serviceSchema, resourceSchema } from "~/modules/services/services.schema";
import { deleteResource, deleteService, deleteServiceCategory, listResources, listServiceCategories, listServices, saveResource, saveService, saveServiceCategory } from "~/modules/services/services.server";
import { listBranches } from "~/modules/branches/branches.server";
import { getEffectivePlan, getUsage } from "~/modules/subscriptions/subscriptions.server";
import { formatDuration, formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Layanan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "service:manage");
  const [services, categories, resources, branches, eff, usage] = await Promise.all([listServices(ctx.businessId), listServiceCategories(ctx.businessId), listResources(ctx.businessId), listBranches(ctx.businessId), getEffectivePlan(ctx.businessId), getUsage(ctx.businessId, ctx.timezone)]);
  return json({
    limit: { services: eff.limits.services, used: usage.services },
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    branches: branches.map((b) => ({ id: b.id, name: b.name })),
    services: services.map((s) => ({ id: s.id, name: s.name, description: s.description, imageUrl: s.imageUrl, price: s.price, discountPrice: s.discountPrice, durationMin: s.durationMin, bufferMin: s.bufferMin, capacity: s.capacity, maxPartySize: s.maxPartySize, requiresStaff: s.requiresStaff, resourceType: s.resourceType, paymentMode: s.paymentMode, depositType: s.depositType, depositValue: s.depositValue, isActive: s.isActive, categoryId: s.categoryId, categoryName: s.category?.name ?? null, branchIds: s.branchLinks.map((l) => l.branchId), bookings: s._count.bookingItems })),
    resources: resources.map((r) => ({ id: r.id, name: r.name, type: r.type, capacity: r.capacity, isActive: r.isActive, branchId: r.branchId })),
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("save-service") }).passthrough(),
  z.object({ intent: z.literal("delete-service"), id: zId }),
  z.object({ intent: z.literal("save-category") }).passthrough(),
  z.object({ intent: z.literal("delete-category"), id: zId }),
  z.object({ intent: z.literal("save-resource") }).passthrough(),
  z.object({ intent: z.literal("delete-resource"), id: zId }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "service:manage");
  const cloned = request.clone();
  const head = await parseForm(request, schema);
  if (!head.ok) return json(head.error, { status: 400 });
  const d = head.data;
  return safeAction(async () => {
    if (d.intent === "delete-service") { await deleteService(ctx.businessId, ctx.user.id, d.id); return success("Layanan dihapus."); }
    if (d.intent === "delete-category") { await deleteServiceCategory(ctx.businessId, ctx.user.id, d.id); return success("Kategori dihapus."); }
    if (d.intent === "delete-resource") { await deleteResource(ctx.businessId, ctx.user.id, d.id); return success("Resource dihapus."); }
    const parsed = await parseForm(cloned, d.intent === "save-service" ? serviceSchema : d.intent === "save-category" ? serviceCategorySchema : resourceSchema);
    if (!parsed.ok) return parsed.error;
    if (d.intent === "save-service") { await saveService(ctx.businessId, ctx.user.id, parsed.data as z.infer<typeof serviceSchema>); return success("Layanan disimpan."); }
    if (d.intent === "save-category") { await saveServiceCategory(ctx.businessId, ctx.user.id, parsed.data as z.infer<typeof serviceCategorySchema>); return success("Kategori disimpan."); }
    await saveResource(ctx.businessId, ctx.user.id, parsed.data as z.infer<typeof resourceSchema>);
    return success("Resource disimpan.");
  });
}

type D = ReturnType<typeof useLoaderData<typeof loader>>;
type Svc = D["services"][number];

function ServiceFields({ s, d }: { s?: Svc; d: D }) {
  const [mode, setMode] = useState<string>(s?.paymentMode ?? "NONE");
  return (
    <div className="space-y-4">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama layanan" name="name" required><Input defaultValue={s?.name} required maxLength={100} /></Field>
        <Field label="Kategori" name="categoryId"><Select defaultValue={s?.categoryId ?? ""}><option value="">Tanpa kategori</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      </div>
      <Field label="Deskripsi" name="description"><Textarea rows={3} defaultValue={s?.description ?? ""} maxLength={1500} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Harga (Rp)" name="price" required><Input type="number" min={0} defaultValue={s?.price ?? 0} required /></Field>
        <Field label="Harga diskon (Rp)" name="discountPrice" hint="Opsional"><Input type="number" min={0} defaultValue={s?.discountPrice ?? ""} /></Field>
        <Field label="Durasi (menit)" name="durationMin" required><Input type="number" min={5} defaultValue={s?.durationMin ?? 60} required /></Field>
        <Field label="Jeda setelah layanan (menit)" name="bufferMin"><Input type="number" min={0} defaultValue={s?.bufferMin ?? 0} /></Field>
        <Field label="Kapasitas" name="capacity" hint="1 = privat; >1 = kelas grup"><Input type="number" min={1} defaultValue={s?.capacity ?? 1} /></Field>
        <Field label="Maks. orang / booking" name="maxPartySize"><Input type="number" min={1} defaultValue={s?.maxPartySize ?? 1} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Pembayaran online" name="paymentMode"><Select value={mode} onChange={(e) => setMode(e.target.value)}><option value="NONE">Tidak wajib</option><option value="DEPOSIT">Deposit</option><option value="FULL">Bayar penuh</option></Select></Field>
        {mode === "DEPOSIT" && <><Field label="Jenis deposit" name="depositType"><Select defaultValue={s?.depositType ?? "PERCENT"}><option value="PERCENT">Persen (%)</option><option value="FIXED">Nominal (Rp)</option></Select></Field><Field label="Nilai deposit" name="depositValue"><Input type="number" min={1} defaultValue={s?.depositValue ?? 30} /></Field></>}
      </div>
      <Field label="Resource khusus (opsional)" name="resourceType" hint="Mis. 'room' atau 'table' — layanan butuh resource bertipe ini."><Input defaultValue={s?.resourceType ?? ""} placeholder="room" /></Field>
      <fieldset className="space-y-2"><legend className="text-sm font-medium">Tersedia di cabang</legend><p className="text-xs text-muted-foreground">Tidak memilih = tersedia di semua cabang.</p>
        <div className="flex flex-wrap gap-3">{d.branches.map((b) => <label key={b.id} className="flex items-center gap-2 text-sm"><Checkbox name="branchIds" value={b.id} defaultChecked={s?.branchIds.includes(b.id)} /> {b.name}</label>)}</div></fieldset>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><Checkbox name="requiresStaff" defaultChecked={s?.requiresStaff ?? true} /> Membutuhkan staf</label>
        <label className="flex items-center gap-2"><Checkbox name="isActive" defaultChecked={s?.isActive ?? true} /> Aktif (dapat dipesan)</label>
      </div>
    </div>
  );
}

export default function Services() {
  const d = useLoaderData<typeof loader>();
  const atLimit = d.limit.services !== -1 && d.limit.used >= d.limit.services;
  return (
    <>
      <PageHeader title="Layanan" description={`${d.limit.used}${d.limit.services === -1 ? "" : ` / ${d.limit.services}`} layanan terpakai`}
        actions={<FormDialog wide trigger={<Button disabled={atLimit}><Plus /> Tambah layanan</Button>} title="Layanan baru" intent="save-service" submitLabel="Simpan layanan"><ServiceFields d={d} /></FormDialog>} />
      {atLimit && <p className="mb-4 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">Batas layanan paket Anda tercapai. Upgrade paket untuk menambah layanan.</p>}
      <Tabs defaultValue="services">
        <TabsList><TabsTrigger value="services">Layanan</TabsTrigger><TabsTrigger value="categories">Kategori</TabsTrigger><TabsTrigger value="resources">Resource</TabsTrigger></TabsList>
        <TabsContent value="services">
          <Card>
            {d.services.length === 0 ? <EmptyState icon={Scissors} title="Belum ada layanan" description="Tambahkan layanan pertama agar pelanggan bisa memesan." /> : (
              <div className="overflow-x-auto"><Table>
                <THead><TR><TH>Layanan</TH><TH>Durasi</TH><TH>Harga</TH><TH>Pembayaran</TH><TH>Status</TH><TH /></TR></THead>
                <TBody>{d.services.map((s) => (
                  <TR key={s.id}>
                    <TD><div className="flex items-center gap-3">{s.imageUrl ? <img src={s.imageUrl} alt="" className="size-10 rounded-lg object-cover" /> : <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Scissors className="size-4" /></span>}<div><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.categoryName ?? "Tanpa kategori"}{s.capacity > 1 ? ` · kelas ${s.capacity} orang` : ""}</p></div></div></TD>
                    <TD>{formatDuration(s.durationMin)}</TD>
                    <TD>{s.discountPrice != null ? <><span className="text-xs text-muted-foreground line-through">{formatRupiah(s.price)}</span><br /></> : null}<strong>{formatRupiah(s.discountPrice ?? s.price)}</strong></TD>
                    <TD>{s.paymentMode === "NONE" ? "—" : s.paymentMode === "FULL" ? "Penuh" : `Deposit ${s.depositType === "PERCENT" ? `${s.depositValue}%` : formatRupiah(s.depositValue)}`}</TD>
                    <TD><Badge tone={s.isActive ? "success" : "muted"}>{s.isActive ? "Aktif" : "Nonaktif"}</Badge></TD>
                    <TD><div className="flex justify-end gap-1">
                      <FormDialog wide trigger={<Button size="icon" variant="ghost" aria-label={`Ubah ${s.name}`}><Pencil /></Button>} title={`Ubah ${s.name}`} intent="save-service"><ServiceFields s={s} d={d} /></FormDialog>
                      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label={`Foto ${s.name}`}><ImagePlus /></Button>} title="Foto layanan" action="/api/resources/upload" encType="multipart/form-data" fields={{ kind: "service", targetId: s.id }} submitLabel="Unggah"><Field label="Gambar (JPG/PNG/WebP, maks 2 MB)" name="file"><Input type="file" accept="image/png,image/jpeg,image/webp" required /></Field></FormDialog>
                      <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label={`Hapus ${s.name}`}><Trash2 /></Button>} title={`Hapus ${s.name}?`} description={s.bookings > 0 ? "Layanan memiliki riwayat booking sehingga hanya diarsipkan (riwayat tetap aman)." : "Layanan akan dihapus."} intent="delete-service" fields={{ id: s.id }} confirmLabel="Hapus" />
                    </div></TD>
                  </TR>
                ))}</TBody>
              </Table></div>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="categories">
          <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Kategori layanan</CardTitle>
            <FormDialog trigger={<Button size="sm"><Plus /> Kategori</Button>} title="Kategori baru" intent="save-category"><Field label="Nama" name="name" required><Input required maxLength={60} /></Field></FormDialog></CardHeader>
            <CardContent>{d.categories.length === 0 ? <EmptyState icon={Tag} title="Belum ada kategori" /> : <ul className="divide-y divide-border">{d.categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2.5"><span>{c.name}</span><div className="flex gap-1">
                <FormDialog trigger={<Button size="icon" variant="ghost" aria-label={`Ubah ${c.name}`}><Pencil /></Button>} title="Ubah kategori" intent="save-category" fields={{ id: c.id }}><Field label="Nama" name="name"><Input defaultValue={c.name} required maxLength={60} /></Field></FormDialog>
                <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label={`Hapus ${c.name}`}><Trash2 /></Button>} title="Hapus kategori?" description="Layanan di kategori ini menjadi tanpa kategori." intent="delete-category" fields={{ id: c.id }} confirmLabel="Hapus" /></div></li>))}</ul>}</CardContent></Card>
        </TabsContent>
        <TabsContent value="resources">
          <Card><CardHeader className="flex-row items-center justify-between"><div><CardTitle>Resource</CardTitle><p className="text-xs text-muted-foreground">Ruangan, meja, lapangan, dll. yang dibutuhkan layanan.</p></div>
            <FormDialog trigger={<Button size="sm" disabled={d.branches.length === 0}><Plus /> Resource</Button>} title="Resource baru" intent="save-resource"><ResourceFields d={d} /></FormDialog></CardHeader>
            <CardContent>{d.resources.length === 0 ? <EmptyState icon={Boxes} title="Belum ada resource" description="Tambahkan jika layanan memerlukan ruangan/meja tertentu." /> : <ul className="divide-y divide-border">{d.resources.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5"><div><p className="font-medium">{r.name} <Badge tone="muted">{r.type}</Badge></p><p className="text-xs text-muted-foreground">Kapasitas {r.capacity} · {d.branches.find((b) => b.id === r.branchId)?.name}{!r.isActive && " · nonaktif"}</p></div><div className="flex gap-1">
                <FormDialog trigger={<Button size="icon" variant="ghost" aria-label={`Ubah ${r.name}`}><Pencil /></Button>} title="Ubah resource" intent="save-resource"><ResourceFields d={d} r={r} /></FormDialog>
                <ConfirmDialog trigger={<Button size="icon" variant="ghost" className="text-destructive" aria-label={`Hapus ${r.name}`}><Trash2 /></Button>} title="Hapus resource?" description="Resource akan dihapus jika tidak sedang dipakai booking aktif." intent="delete-resource" fields={{ id: r.id }} confirmLabel="Hapus" /></div></li>))}</ul>}</CardContent></Card>
        </TabsContent>
      </Tabs>
    </>
  );
}

function ResourceFields({ d, r }: { d: D; r?: D["resources"][number] }) {
  return (
    <div className="space-y-4">
      {r && <input type="hidden" name="id" value={r.id} />}
      <Field label="Cabang" name="branchId"><Select defaultValue={r?.branchId ?? d.branches[0]?.id}>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Nama" name="name" required><Input defaultValue={r?.name} required placeholder="Ruang 1" /></Field><Field label="Tipe" name="type" required hint="Cocok dengan 'Resource khusus' pada layanan."><Input defaultValue={r?.type} required placeholder="room" /></Field></div>
      <Field label="Kapasitas" name="capacity"><Input type="number" min={1} defaultValue={r?.capacity ?? 1} /></Field>
      <label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={r?.isActive ?? true} /> Aktif</label>
    </div>
  );
}

