import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Banknote, CalendarClock, Check, ChevronLeft, FileText, Mail, Phone, RotateCcw, UserCheck, UserX, XCircle } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { SlotPicker } from "~/components/booking/slot-picker";
import { StatusTimeline } from "~/components/booking/status-timeline";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input, Select, Textarea } from "~/components/ui/input";
import { Field, QuickAction } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { emptyToUndefined, success, zId, zIsoDateTime, zOptionalText, zRupiah } from "~/lib/validation/common";
import { cancelBooking, completeBooking, checkInBooking, confirmManually, getBusinessBooking, markNoShow, rescheduleBooking, updateBookingNotes, BookingError, remainingBalance } from "~/modules/bookings/bookings.server";
import { recordManualPayment } from "~/modules/payments/payments.server";
import { createManualRefund } from "~/modules/payments/refunds.server";
import { formatDate, formatDateTime, formatRupiah, formatTimeRange } from "~/lib/utils/format";
import type { SlotDTO } from "~/types";

export const meta: MetaFunction = () => [{ title: "Detail Booking — Reservio" }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "booking:read");
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Booking tidak ditemukan.", { status: 404 });
  const onlyOwn = !ctx.can("booking:manage");
  let b;
  try { b = await getBusinessBooking(ctx.businessId, id.data, onlyOwn ? ctx.staffProfileId ?? "00000000-0000-0000-0000-000000000000" : null); }
  catch (e) { if (e instanceof BookingError) throw new Response("Booking tidak ditemukan.", { status: 404 }); throw e; }
  const item = b.items[0];
  return json({
    timezone: ctx.timezone,
    can: { manage: ctx.can("booking:manage"), checkin: ctx.can("booking:checkin"), complete: ctx.can("booking:complete"), pay: ctx.can("payment:manage"), refund: ctx.can("refund:manage"), payRead: ctx.can("payment:read"), customer: ctx.can("customer:read") },
    balance: remainingBalance(b),
    booking: {
      id: b.id, reference: b.reference, status: b.status, paymentStatus: b.paymentStatus, source: b.source, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(),
      subtotalAmount: b.subtotalAmount, discountAmount: b.discountAmount, totalAmount: b.totalAmount, paidAmount: b.paidAmount, refundedAmount: b.refundedAmount, requiredPayment: b.requiredPayment,
      partySize: b.partySize, notes: b.notes, cancelReason: b.cancelReason, coupon: b.coupon?.code ?? null, rescheduleCount: b.rescheduleCount, checkedInAt: b.checkedInAt?.toISOString() ?? null,
      customer: { id: b.customer.id, name: b.customer.name, email: b.customer.email, phone: b.customer.phone }, branch: { id: b.branch.id, name: b.branch.name },
      staff: b.staff?.user.profile?.fullName ?? null, staffId: b.staff?.id ?? null, serviceId: item?.serviceId ?? null,
      resources: b.resources.map((r) => r.resource.name),
      items: b.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
      history: b.history.map((h) => ({ id: h.id, toStatus: h.toStatus, note: h.note, createdAt: h.createdAt.toISOString() })),
      payments: b.payments.map((p) => ({ id: p.id, status: p.status, type: p.type, method: p.method, provider: p.provider, amount: p.amount, createdAt: p.createdAt.toISOString() })),
      refunds: b.refunds.map((r) => ({ id: r.id, amount: r.amount, status: r.status, reason: r.reason })),
      invoices: b.invoices.map((i) => ({ id: i.id, number: i.number })),
      review: b.review ? { rating: b.review.rating, comment: b.review.comment } : null,
    },
    businessId: ctx.businessId,
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("confirm") }),
  z.object({ intent: z.literal("checkin") }),
  z.object({ intent: z.literal("complete") }),
  z.object({ intent: z.literal("no-show") }),
  z.object({ intent: z.literal("cancel"), reason: zOptionalText(300), refundPercent: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(100).optional()) }),
  z.object({ intent: z.literal("reschedule"), startsAt: zIsoDateTime, staffId: z.string().optional() }),
  z.object({ intent: z.literal("pay"), amount: zRupiah, method: z.enum(["cash", "bank_transfer", "qris", "card", "other"]) }),
  z.object({ intent: z.literal("refund"), amount: zRupiah, reason: z.string().trim().min(3, "Alasan wajib diisi").max(300) }),
  z.object({ intent: z.literal("notes"), notes: z.string().trim().max(1000).default("") }),
]);

export async function action({ request, params }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "booking:read");
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Booking tidak ditemukan.", { status: 404 });
  const parsed = await parseForm(request, schema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const d = parsed.data;
  const ops = { businessId: ctx.businessId, actorId: ctx.user.id, staffProfileId: ctx.staffProfileId, canManage: ctx.can("booking:manage") };
  const need = (p: Parameters<typeof ctx.can>[0]) => { if (!ctx.can(p)) throw new Response("Anda tidak memiliki izin untuk tindakan ini.", { status: 403 }); };

  return safeAction(async () => {
    switch (d.intent) {
      case "confirm": need("booking:manage"); await confirmManually(ops, id.data); return success("Booking dikonfirmasi.");
      case "checkin": need("booking:checkin"); await checkInBooking(ops, { id: id.data }); return success("Check-in berhasil.");
      case "complete": need("booking:complete"); await completeBooking(ops, id.data); return success("Layanan ditandai selesai.");
      case "no-show": need("booking:manage"); await markNoShow(ops, id.data); return success("Ditandai tidak hadir.");
      case "cancel": {
        need("booking:manage");
        const r = await cancelBooking(id.data, { kind: "business", actorId: ctx.user.id, businessId: ctx.businessId, refundPercent: d.refundPercent }, d.reason);
        return success(r.paid > 0 ? `Booking dibatalkan. Refund ${formatRupiah(r.amount)} diproses.` : "Booking dibatalkan.");
      }
      case "reschedule": need("booking:manage"); await rescheduleBooking(id.data, { kind: "business", actorId: ctx.user.id, businessId: ctx.businessId }, new Date(d.startsAt), d.staffId || null); return success("Jadwal diubah. Pelanggan diberi tahu.");
      case "pay": need("payment:manage"); await recordManualPayment({ businessId: ctx.businessId, actorId: ctx.user.id }, id.data, d.amount, d.method); return success("Pembayaran dicatat.");
      case "refund": need("refund:manage"); await createManualRefund(ctx.businessId, ctx.user.id, id.data, d.amount, d.reason); return success("Refund diproses.");
      case "notes": need("booking:manage"); await updateBookingNotes(ctx.businessId, id.data, d.notes); return success("Catatan disimpan.");
    }
  });
}

function Reschedule({ b, tz, businessId }: { b: { branch: { id: string }; serviceId: string | null; staffId: string | null; partySize: number }; tz: string; businessId: string }) {
  const [slot, setSlot] = useState<SlotDTO | null>(null);
  if (!b.serviceId) return null;
  return (<div className="space-y-3"><input type="hidden" name="startsAt" value={slot?.startsAt ?? ""} /><input type="hidden" name="staffId" value={b.staffId ?? ""} />
    <SlotPicker businessId={businessId} branchId={b.branch.id} serviceId={b.serviceId} staffId={b.staffId ?? ""} partySize={b.partySize} timezone={tz} maxAdvanceDays={365} value={slot} onChange={setSlot} />{!slot && <p className="text-xs text-muted-foreground">Pilih jam baru.</p>}</div>);
}

export default function BusinessBookingDetail() {
  const { booking: b, can, balance, timezone: tz, businessId } = useLoaderData<typeof loader>();
  const s = b.status;
  return (
    <>
      <Link to="/business/bookings" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" /> Semua booking</Link>
      <PageHeader title={b.items.map((i) => i.name).join(", ")} description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{b.reference}</span><StatusBadge kind="booking" value={s} /><StatusBadge kind="payment" value={b.paymentStatus} /></span>}
        actions={<>
          {s === "PENDING" && can.manage && b.requiredPayment <= b.paidAmount && <QuickAction intent="confirm" variant="default" size="default"><Check /> Konfirmasi</QuickAction>}
          {s === "CONFIRMED" && can.checkin && <QuickAction intent="checkin" variant="default" size="default"><UserCheck /> Check-in</QuickAction>}
          {(s === "CHECKED_IN" || (s === "CONFIRMED" && can.manage)) && can.complete && <QuickAction intent="complete" variant="success" size="default"><Check /> Selesaikan</QuickAction>}
          {s === "CONFIRMED" && can.manage && <QuickAction intent="no-show" variant="outline" size="default" confirm="Tandai pelanggan tidak hadir?"><UserX /> Tidak hadir</QuickAction>}
        </>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Detail layanan</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <p><span className="text-muted-foreground">Tanggal</span><br /><strong>{formatDate(b.startsAt, tz)}</strong></p>
              <p><span className="text-muted-foreground">Jam</span><br /><strong>{formatTimeRange(b.startsAt, b.endsAt, tz)}</strong></p>
              <p><span className="text-muted-foreground">Cabang</span><br /><strong>{b.branch.name}</strong></p>
              <p><span className="text-muted-foreground">Staf</span><br /><strong>{b.staff ?? "Belum ditentukan"}</strong>{b.resources.length > 0 && <span className="text-muted-foreground"> · {b.resources.join(", ")}</span>}</p>
              <p><span className="text-muted-foreground">Jumlah orang</span><br /><strong>{b.partySize}</strong></p>
              <p><span className="text-muted-foreground">Sumber</span><br /><strong>{b.source === "ONLINE" ? "Online" : "Manual / walk-in"}</strong></p>
              {b.checkedInAt && <p><span className="text-muted-foreground">Check-in</span><br /><strong>{formatDateTime(b.checkedInAt, tz)}</strong></p>}
              {b.cancelReason && <p className="sm:col-span-2 text-destructive">Alasan pembatalan: {b.cancelReason}</p>}
              {can.manage && (
                <div className="sm:col-span-2">
                  <FormDialog trigger={<Button variant="outline" size="sm">Catatan internal{b.notes ? " ✎" : ""}</Button>} title="Catatan booking" intent="notes"><Field label="Catatan" name="notes"><Textarea rows={5} maxLength={1000} defaultValue={b.notes ?? ""} /></Field></FormDialog>
                  {b.notes && <p className="mt-2 whitespace-pre-line rounded-lg bg-muted/50 p-3">{b.notes}</p>}
                </div>
              )}
            </CardContent>
          </Card>

          {can.payRead && (
            <Card>
              <CardHeader className="flex-row items-center justify-between"><CardTitle>Pembayaran</CardTitle>
                <div className="flex flex-wrap gap-2">
                  {can.pay && balance > 0 && !["CANCELLED", "EXPIRED"].includes(s) && (
                    <FormDialog trigger={<Button size="sm"><Banknote /> Catat pembayaran</Button>} title="Catat pembayaran" description={`Sisa tagihan ${formatRupiah(balance)}.`} intent="pay" submitLabel="Simpan">
                      <Field label="Nominal (Rp)" name="amount"><Input type="number" min={1} max={balance} defaultValue={balance} required /></Field>
                      <Field label="Metode" name="method"><Select defaultValue="cash"><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option><option value="qris">QRIS</option><option value="card">Kartu (EDC)</option><option value="other">Lainnya</option></Select></Field>
                    </FormDialog>
                  )}
                  {can.refund && b.paidAmount - b.refundedAmount > 0 && (
                    <FormDialog trigger={<Button size="sm" variant="outline"><RotateCcw /> Refund</Button>} title="Refund manual" description={`Maksimal ${formatRupiah(b.paidAmount - b.refundedAmount)}.`} intent="refund" submitLabel="Proses refund" destructive>
                      <Field label="Nominal (Rp)" name="amount"><Input type="number" min={1} max={b.paidAmount - b.refundedAmount} required /></Field>
                      <Field label="Alasan" name="reason"><Textarea rows={3} required maxLength={300} /></Field>
                    </FormDialog>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="divide-y divide-border rounded-xl border border-border">
                  {b.items.map((i) => <div key={i.id} className="flex justify-between p-3"><span>{i.name} × {i.quantity}</span><span>{formatRupiah(i.unitPrice * i.quantity)}</span></div>)}
                  {b.discountAmount > 0 && <div className="flex justify-between p-3 text-success"><span>Diskon {b.coupon ? `(${b.coupon})` : ""}</span><span>− {formatRupiah(b.discountAmount)}</span></div>}
                  <div className="flex justify-between p-3 font-bold"><span>Total</span><span>{formatRupiah(b.totalAmount)}</span></div>
                  <div className="flex justify-between p-3"><span className="text-muted-foreground">Dibayar</span><span>{formatRupiah(b.paidAmount)}</span></div>
                  {b.refundedAmount > 0 && <div className="flex justify-between p-3"><span className="text-muted-foreground">Direfund</span><span>{formatRupiah(b.refundedAmount)}</span></div>}
                </div>
                {b.payments.length > 0 && <ul className="space-y-1.5 text-xs">{b.payments.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 text-muted-foreground"><span>{formatDateTime(p.createdAt, tz)} · {p.provider} {p.method ? `· ${p.method}` : ""}</span><span className="flex items-center gap-2 text-foreground">{formatRupiah(p.amount)} <StatusBadge kind="paymentRecord" value={p.status} /></span></li>)}</ul>}
                {b.refunds.length > 0 && <ul className="space-y-1.5 text-xs">{b.refunds.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 text-muted-foreground"><span>Refund · {r.reason ?? "-"}</span><span className="flex items-center gap-2 text-foreground">{formatRupiah(r.amount)} <StatusBadge kind="refund" value={r.status} /></span></li>)}</ul>}
                {b.invoices.length > 0 && <div className="flex flex-wrap gap-2">{b.invoices.map((i) => <a key={i.id} href={`/api/resources/invoice/${i.id}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><FileText /> {i.number}</a>)}</div>}
              </CardContent>
            </Card>
          )}
          <Card><CardHeader><CardTitle>Riwayat status</CardTitle></CardHeader><CardContent><StatusTimeline items={b.history} timezone={tz} /></CardContent></Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Pelanggan</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="font-semibold">{can.customer ? <Link to={`/business/customers/${b.customer.id}`} className="text-primary hover:underline">{b.customer.name}</Link> : b.customer.name}</p>
              {b.customer.email && <p className="flex items-center gap-2 text-muted-foreground"><Mail className="size-4" />{b.customer.email}</p>}
              {b.customer.phone && <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-4" />{b.customer.phone}</p>}
            </CardContent>
          </Card>
          {can.manage && ["PENDING", "CONFIRMED"].includes(s) && (
            <Card className="space-y-3 p-5">
              <p className="font-semibold">Tindakan</p>
              {s === "CONFIRMED" && <FormDialog wide trigger={<Button variant="outline" className="w-full"><CalendarClock /> Ubah jadwal</Button>} title="Ubah jadwal booking" description="Pelanggan akan diberi tahu otomatis." intent="reschedule" submitLabel="Simpan jadwal"><Reschedule b={b} tz={tz} businessId={businessId} /></FormDialog>}
              <FormDialog trigger={<Button variant="outline" className="w-full text-destructive"><XCircle /> Batalkan booking</Button>} title="Batalkan booking?" description="Pelanggan akan diberi tahu. Atur persentase refund jika sudah membayar." intent="cancel" submitLabel="Batalkan booking" destructive>
                <Field label="Alasan" name="reason"><Textarea rows={3} maxLength={300} /></Field>
                {b.paidAmount > 0 && <Field label="Persentase refund (%)" name="refundPercent" hint="Kosongkan untuk refund penuh (100%)."><Input type="number" min={0} max={100} placeholder="100" /></Field>}
              </FormDialog>
            </Card>
          )}
          {b.review && <Card className="p-5 text-sm"><p className="font-semibold">Ulasan pelanggan</p><p className="mt-1">{"★".repeat(b.review.rating)}{"☆".repeat(5 - b.review.rating)}</p>{b.review.comment && <p className="mt-1 text-muted-foreground">{b.review.comment}</p>}</Card>}
        </aside>
      </div>
    </>
  );
}
