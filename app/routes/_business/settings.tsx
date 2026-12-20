import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { ImagePlus, Mail, RotateCcw } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { ActionForm, Field, QuickAction, SubmitButton } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success } from "~/lib/validation/common";
import { getBusiness, getSettings, listCategories, parseRefundTiers, updateBusiness, updateSettings } from "~/modules/businesses/businesses.server";
import { settingsSchema, updateBusinessSchema } from "~/modules/businesses/businesses.schema";
import { listLogs, listTemplates, resetTemplate, saveTemplate } from "~/modules/notifications/notifications.server";
import { templateSchema } from "~/modules/notifications/notifications.schema";
import { DEFAULT_TEMPLATES } from "~/modules/notifications/templates";
import type { TemplateKey } from "~/modules/notifications/templates";
import { formatDateTime } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Pengaturan — Reservio" }];

const vars = (key: TemplateKey) => {
  const d = DEFAULT_TEMPLATES[key];
  return [...new Set([...(d.subject + d.body).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!))];
};

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "settings:manage");
  const [biz, settings, categories, templates, logs] = await Promise.all([getBusiness(ctx.businessId), getSettings(ctx.businessId), listCategories(), listTemplates(ctx.businessId), listLogs(ctx.businessId, 1)]);
  if (!biz) throw new Response("Bisnis tidak ditemukan", { status: 404 });
  const tiers = parseRefundTiers(settings.refundTiers);
  return json({
    timezone: ctx.timezone,
    biz: { name: biz.name, slug: biz.slug, categoryId: biz.categoryId, description: biz.description, phone: biz.phone, email: biz.email, website: biz.website, timezone: biz.timezone, logoUrl: biz.logoUrl, coverUrl: biz.coverUrl },
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    settings: {
      slotIntervalMin: settings.slotIntervalMin, minNoticeMin: settings.minNoticeMin, maxAdvanceDays: settings.maxAdvanceDays, bookingExpiryMin: settings.bookingExpiryMin, autoConfirm: settings.autoConfirm,
      cancellationWindowHours: settings.cancellationWindowHours, rescheduleWindowHours: settings.rescheduleWindowHours, maxReschedules: settings.maxReschedules,
      tier1Hours: tiers[0]?.hoursBefore ?? 48, tier1Percent: tiers[0]?.percent ?? 100, tier2Hours: tiers[1]?.hoursBefore ?? 24, tier2Percent: tiers[1]?.percent ?? 50, tier3Percent: tiers[2]?.percent ?? 0,
      reminderHoursBefore: settings.reminderHoursBefore, checkinOpensMinBefore: settings.checkinOpensMinBefore, policyText: settings.policyText ?? "", notifyWhatsapp: settings.notifyWhatsapp, loyaltyEnabled: settings.loyaltyEnabled, loyaltyPointsPer10k: settings.loyaltyPointsPer10k,
    },
    templates: templates.map((t) => ({ ...t, vars: vars(t.key) })),
    logs: logs.items.map((l) => ({ id: l.id, at: l.createdAt.toISOString(), channel: l.channel, template: l.templateKey, recipient: l.recipient, status: l.status, error: l.error })),
  });
}

const head = z.object({ intent: z.enum(["profile", "policies", "template", "template-reset"]) });

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "settings:manage");
  const raw = request.clone();
  const h = await parseForm(request, head.passthrough());
  if (!h.ok) return json(h.error, { status: 400 });
  return safeAction(async () => {
    switch (h.data.intent) {
      case "profile": {
        const p = await parseForm(raw, updateBusinessSchema);
        if (!p.ok) return p.error;
        await updateBusiness(ctx.businessId, ctx.user.id, p.data);
        return success("Profil bisnis diperbarui.");
      }
      case "policies": {
        const p = await parseForm(raw, settingsSchema);
        if (!p.ok) return p.error;
        await updateSettings(ctx.businessId, ctx.user.id, p.data);
        return success("Pengaturan booking disimpan.");
      }
      case "template": {
        const p = await parseForm(raw, templateSchema);
        if (!p.ok) return p.error;
        await saveTemplate(ctx.businessId, p.data.key, p.data.subject, p.data.body);
        return success("Template disimpan.");
      }
      case "template-reset": {
        const p = await parseForm(raw, z.object({ key: templateSchema.shape.key }));
        if (!p.ok) return p.error;
        await resetTemplate(ctx.businessId, p.data.key);
        return success("Template dikembalikan ke bawaan.");
      }
    }
  });
}

const MIN_OPTIONS = [5, 10, 15, 20, 30, 45, 60];

export default function Settings() {
  const d = useLoaderData<typeof loader>();
  const s = d.settings;
  return (
    <>
      <PageHeader title="Pengaturan Bisnis" description="Profil, aturan booking, kebijakan refund, dan notifikasi." />
      <Tabs defaultValue="profile">
        <TabsList><TabsTrigger value="profile">Profil</TabsTrigger><TabsTrigger value="policies">Booking & Refund</TabsTrigger><TabsTrigger value="notifications">Notifikasi</TabsTrigger></TabsList>

        <TabsContent value="profile" className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Profil bisnis</CardTitle><CardDescription>Halaman publik: /booking/{d.biz.slug}</CardDescription></CardHeader>
            <CardContent>
              <ActionForm className="space-y-4">
                <input type="hidden" name="intent" value="profile" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nama bisnis" name="name" required><Input defaultValue={d.biz.name} required minLength={3} maxLength={80} /></Field>
                  <Field label="Kategori" name="categoryId"><Select defaultValue={d.biz.categoryId ?? ""}><option value="">— Pilih —</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
                  <Field label="Telepon" name="phone"><Input defaultValue={d.biz.phone ?? ""} inputMode="tel" maxLength={20} /></Field>
                  <Field label="Email bisnis" name="email"><Input type="email" defaultValue={d.biz.email ?? ""} /></Field>
                  <Field label="Situs web" name="website"><Input type="url" placeholder="https://" defaultValue={d.biz.website ?? ""} /></Field>
                  <Field label="Zona waktu" name="timezone" hint="Semua jadwal dihitung dalam zona waktu ini."><Select defaultValue={d.biz.timezone}><option value="Asia/Jakarta">WIB (Jakarta)</option><option value="Asia/Makassar">WITA (Makassar)</option><option value="Asia/Jayapura">WIT (Jayapura)</option></Select></Field>
                </div>
                <Field label="Deskripsi" name="description"><Textarea rows={4} maxLength={1000} defaultValue={d.biz.description ?? ""} /></Field>
                <SubmitButton>Simpan profil</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Branding</CardTitle><CardDescription>Logo dan sampul tampil di halaman booking publik.</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {([["business-logo", "Logo", d.biz.logoUrl], ["business-cover", "Sampul", d.biz.coverUrl]] as const).map(([kind, label, url]) => (
                <div key={kind} className="flex items-center gap-4 rounded-xl border border-border p-4">
                  <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">{url ? <img src={url} alt={label} className="size-full object-cover" /> : <ImagePlus className="size-6 text-muted-foreground" />}</div>
                  <div className="min-w-0 flex-1"><p className="font-medium">{label}</p><p className="text-xs text-muted-foreground">{url ? "Sudah diunggah" : "Belum ada"}</p></div>
                  <FormDialog trigger={<Button size="sm" variant="outline">Unggah</Button>} title={`Unggah ${label.toLowerCase()}`} action="/api/resources/upload" encType="multipart/form-data" fields={{ kind }} submitLabel="Unggah">
                    <Field label="Gambar (JPG/PNG/WebP, maks 5 MB)" name="file"><Input type="file" accept="image/png,image/jpeg,image/webp" required /></Field>
                  </FormDialog>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="policies">
          <ActionForm className="space-y-6">
            <input type="hidden" name="intent" value="policies" />
            <Card>
              <CardHeader><CardTitle>Aturan booking</CardTitle></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Interval slot (menit)" name="slotIntervalMin"><Select defaultValue={String(s.slotIntervalMin)}>{MIN_OPTIONS.map((m) => <option key={m} value={m}>{m} menit</option>)}</Select></Field>
                <Field label="Pemesanan minimal sebelum (menit)" name="minNoticeMin"><Input type="number" min={0} defaultValue={s.minNoticeMin} /></Field>
                <Field label="Maks. pemesanan ke depan (hari)" name="maxAdvanceDays"><Input type="number" min={1} max={365} defaultValue={s.maxAdvanceDays} /></Field>
                <Field label="Batas waktu bayar (menit)" name="bookingExpiryMin" hint="Booking belum dibayar otomatis kedaluwarsa."><Input type="number" min={5} defaultValue={s.bookingExpiryMin} /></Field>
                <Field label="Jendela check-in (menit sebelum mulai)" name="checkinOpensMinBefore"><Input type="number" min={0} defaultValue={s.checkinOpensMinBefore} /></Field>
                <Field label="Pengingat (jam sebelum mulai)" name="reminderHoursBefore"><Input type="number" min={1} max={168} defaultValue={s.reminderHoursBefore} /></Field>
                <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3"><Checkbox name="autoConfirm" defaultChecked={s.autoConfirm} /> Konfirmasi otomatis setelah pembayaran/booking dibuat</label>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Pembatalan & jadwal ulang</CardTitle></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-3">
                <Field label="Batas pembatalan (jam sebelum)" name="cancellationWindowHours"><Input type="number" min={0} defaultValue={s.cancellationWindowHours} /></Field>
                <Field label="Batas jadwal ulang (jam sebelum)" name="rescheduleWindowHours"><Input type="number" min={0} defaultValue={s.rescheduleWindowHours} /></Field>
                <Field label="Maks. jadwal ulang" name="maxReschedules"><Input type="number" min={0} max={10} defaultValue={s.maxReschedules} /></Field>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Kebijakan refund bertingkat</CardTitle><CardDescription>Persentase pembayaran yang dikembalikan menurut sisa waktu sebelum layanan dimulai.</CardDescription></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-3 rounded-xl border border-border p-4"><p className="text-sm font-semibold">Tingkat 1</p>
                  <Field label="Lebih dari … jam sebelum" name="tier1Hours"><Input type="number" min={0} defaultValue={s.tier1Hours} /></Field>
                  <Field label="Refund (%)" name="tier1Percent"><Input type="number" min={0} max={100} defaultValue={s.tier1Percent} /></Field></div>
                <div className="space-y-3 rounded-xl border border-border p-4"><p className="text-sm font-semibold">Tingkat 2</p>
                  <Field label="Lebih dari … jam sebelum" name="tier2Hours"><Input type="number" min={0} defaultValue={s.tier2Hours} /></Field>
                  <Field label="Refund (%)" name="tier2Percent"><Input type="number" min={0} max={100} defaultValue={s.tier2Percent} /></Field></div>
                <div className="space-y-3 rounded-xl border border-border p-4"><p className="text-sm font-semibold">Setelahnya</p>
                  <Field label="Refund (%)" name="tier3Percent"><Input type="number" min={0} max={100} defaultValue={s.tier3Percent} /></Field></div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Lainnya</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <Field label="Teks kebijakan (ditampilkan ke pelanggan)" name="policyText"><Textarea rows={4} maxLength={3000} defaultValue={s.policyText} /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm"><Checkbox name="notifyWhatsapp" defaultChecked={s.notifyWhatsapp} /> Kirim notifikasi WhatsApp (jika penyedia dikonfigurasi)</label>
                  <label className="flex items-center gap-2 text-sm"><Checkbox name="loyaltyEnabled" defaultChecked={s.loyaltyEnabled} /> Aktifkan poin loyalitas</label>
                  <Field label="Poin per Rp 10.000" name="loyaltyPointsPer10k"><Input type="number" min={0} max={100} defaultValue={s.loyaltyPointsPer10k} /></Field>
                </div>
              </CardContent>
            </Card>
            <div className="flex justify-end"><SubmitButton>Simpan pengaturan</SubmitButton></div>
          </ActionForm>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Template pesan</CardTitle><CardDescription>Sesuaikan isi email/notifikasi. Gunakan variabel dalam kurung kurawal ganda, mis. {"{{name}}"}.</CardDescription></CardHeader>
            <ul className="divide-y divide-border">
              {d.templates.map((t) => (
                <li key={t.key} className="flex flex-wrap items-center gap-3 px-6 py-4">
                  <Mail className="size-4 text-muted-foreground" />
                  <div className="min-w-0 flex-1"><p className="font-medium">{t.label} {t.customized && <Badge tone="info">Kustom</Badge>}</p><p className="truncate text-sm text-muted-foreground">{t.subject}</p></div>
                  <FormDialog wide trigger={<Button size="sm" variant="outline">Ubah</Button>} title={t.label} description={t.vars.length ? `Variabel: ${t.vars.map((v) => `{{${v}}}`).join(", ")}` : undefined} intent="template" fields={{ key: t.key }}>
                    <div className="space-y-4">
                      <Field label="Subjek" name="subject"><Input defaultValue={t.subject} required maxLength={200} /></Field>
                      <Field label="Isi pesan" name="body"><Textarea rows={6} defaultValue={t.body} required maxLength={2000} /></Field>
                    </div>
                  </FormDialog>
                  {t.customized && <QuickAction intent="template-reset" fields={{ key: t.key }} variant="ghost" confirm="Kembalikan template ke bawaan?"><RotateCcw /> Reset</QuickAction>}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader><CardTitle>Log pengiriman terbaru</CardTitle></CardHeader>
            {d.logs.length === 0 ? <p className="px-6 pb-6 text-sm text-muted-foreground">Belum ada pesan terkirim.</p> : (
              <div className="overflow-x-auto"><Table>
                <THead><TR><TH>Waktu</TH><TH>Kanal</TH><TH>Template</TH><TH>Penerima</TH><TH>Status</TH></TR></THead>
                <TBody>{d.logs.map((l) => <TR key={l.id}><TD className="whitespace-nowrap">{formatDateTime(l.at, d.timezone)}</TD><TD>{l.channel}</TD><TD className="font-mono text-xs">{l.template}</TD><TD className="max-w-[200px] truncate">{l.recipient}</TD><TD><Badge tone={l.status === "SENT" ? "success" : l.status === "FAILED" ? "danger" : "muted"} title={l.error ?? undefined}>{l.status}</Badge></TD></TR>)}</TBody>
              </Table></div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
