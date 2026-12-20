import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CalendarClock, ChevronLeft, FileText, MapPin, Phone, Star, Wallet } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { QrCard } from "~/components/booking/qr-card";
import { SlotPicker } from "~/components/booking/slot-picker";
import { StatusTimeline } from "~/components/booking/status-timeline";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Select, Textarea } from "~/components/ui/input";
import { FormDialog } from "~/components/shared/form-dialog";
import { Field, QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireUser } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zIsoDateTime, zOptionalText } from "~/lib/validation/common";
import { cancelBooking, getCustomerBooking, rescheduleBooking, remainingBalance } from "~/modules/bookings/bookings.server";
import { startBookingPayment } from "~/modules/payments/payments.server";
import { createReview } from "~/modules/reviews/reviews.server";
import { parseRefundTiers } from "~/modules/businesses/businesses.server";
import { refundPercentFor } from "~/modules/bookings/bookings.rules";
import { formatDate, formatDateTime, formatRupiah, formatTimeRange } from "~/lib/utils/format";
import type { SlotDTO } from "~/types";

export const meta: MetaFunction = () => [{ title: "Detail Booking — Reservio" }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Booking tidak ditemukan.", { status: 404 });
  let b;
  try { b = await getCustomerBooking(user.id, id.data); } catch { throw new Response("Booking tidak ditemukan.", { status: 404 }); }
  const s = b.business.settings;
  const hoursUntil = (b.startsAt.getTime() - Date.now()) / 3_600_000;
  const active = b.status === "PENDING" || b.status === "CONFIRMED";
  const canCancel = active && (b.status === "PENDING" || hoursUntil >= (s?.cancellationWindowHours ?? 2));
  const canReschedule = b.status === "CONFIRMED" && hoursUntil >= (s?.rescheduleWindowHours ?? 6) && b.rescheduleCount < (s?.maxReschedules ?? 2);
  const item = b.items[0];
  return json({
    booking: {
      id: b.id, reference: b.reference, qrToken: b.qrToken, status: b.status, paymentStatus: b.paymentStatus, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), timezone: b.timezone,
      subtotalAmount: b.subtotalAmount, discountAmount: b.discountAmount, totalAmount: b.totalAmount, paidAmount: b.paidAmount, refundedAmount: b.refundedAmount, requiredPayment: b.requiredPayment,
      partySize: b.partySize, notes: b.notes, cancelReason: b.cancelReason, coupon: b.coupon?.code ?? null, rescheduleCount: b.rescheduleCount, expiresAt: b.expiresAt?.toISOString() ?? null,
      business: { id: b.business.id, name: b.business.name, slug: b.business.slug, phone: b.business.phone }, branch: { id: b.branch.id, name: b.branch.name, address: b.branch.address },
      staff: b.staff?.user.profile?.fullName ?? null, staffId: b.staff?.id ?? null, serviceId: item?.serviceId ?? null,
      items: b.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
      history: b.history.map((h) => ({ id: h.id, toStatus: h.toStatus, note: h.note, createdAt: h.createdAt.toISOString() })),
      payments: b.payments.map((p) => ({ id: p.id, status: p.status, type: p.type, amount: p.amount, createdAt: p.createdAt.toISOString() })),
      refunds: b.refunds.map((r) => ({ id: r.id, amount: r.amount, status: r.status })),
      invoices: b.invoices.map((i) => ({ id: i.id, number: i.number })),
      review: b.review ? { rating: b.review.rating, comment: b.review.comment } : null,
    },
    balance: remainingBalance(b),
    canCancel, canReschedule,
    refundPercentIfCancelNow: b.paidAmount > 0 && b.status === "CONFIRMED" ? refundPercentFor(parseRefundTiers(s?.refundTiers ?? []), hoursUntil) : null,
    policy: s?.policyText ?? null,
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("cancel"), reason: zOptionalText(300) }),
  z.object({ intent: z.literal("reschedule"), startsAt: zIsoDateTime, staffId: z.string().optional() }),
  z.object({ intent: z.literal("pay") }),
  z.object({ intent: z.literal("pay-balance") }),
  z.object({ intent: z.literal("review"), rating: z.coerce.number().int().min(1).max(5), comment: zOptionalText(1000) }),
]);

export async function action({ request, params }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Booking tidak ditemukan.", { status: 404 });
  const parsed = await parseForm(request, schema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const d = parsed.data;
  return safeAction(async () => {
    switch (d.intent) {
      case "cancel": {
        const r = await cancelBooking(id.data, { kind: "customer", userId: user.id }, d.reason);
        return success(r.paid > 0 ? (r.amount > 0 ? `Booking dibatalkan. Refund ${formatRupiah(r.amount)} sedang diproses.` : "Booking dibatalkan. Sesuai kebijakan, tidak ada refund.") : "Booking dibatalkan.");
      }
      case "reschedule":
        await rescheduleBooking(id.data, { kind: "customer", userId: user.id }, new Date(d.startsAt), d.staffId || null);
        return success("Jadwal berhasil diubah.");
      case "pay":
      case "pay-balance": {
        const { url } = await startBookingPayment(user.id, id.data, d.intent === "pay" ? "required" : "balance");
        return redirect(url);
      }
      case "review":
        await createReview(user.id, id.data, d.rating, d.comment);
        return success("Terima kasih atas ulasan Anda!");
    }
  });
}

function RescheduleFields({ b }: { b: { business: { id: string }; branch: { id: string }; serviceId: string | null; staffId: string | null; partySize: number; timezone: string }; }) {
  const [slot, setSlot] = useState<SlotDTO | null>(null);
  if (!b.serviceId) return <p className="text-sm text-muted-foreground">Layanan tidak ditemukan.</p>;
  return (
    <div className="space-y-3">
      <input type="hidden" name="startsAt" value={slot?.startsAt ?? ""} />
      <input type="hidden" name="staffId" value={b.staffId ?? ""} />
      <SlotPicker businessId={b.business.id} branchId={b.branch.id} serviceId={b.serviceId} staffId={b.staffId ?? ""} partySize={b.partySize} timezone={b.timezone} maxAdvanceDays={60} value={slot} onChange={setSlot} />
      {!slot && <p className="text-xs text-muted-foreground">Pilih jam baru untuk melanjutkan.</p>}
    </div>
  );
}

export default function CustomerBookingDetail() {
  const { booking: b, balance, canCancel, canReschedule, refundPercentIfCancelNow, policy } = useLoaderData<typeof loader>();
  const active = ["CONFIRMED", "CHECKED_IN"].includes(b.status);
  return (
    <>
      <Link to="/account/bookings" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" /> Kembali</Link>
      <PageHeader title={b.items.map((i) => i.name).join(", ")} description={<span className="flex flex-wrap items-center gap-2">{b.business.name} · <span className="font-mono">{b.reference}</span> <StatusBadge kind="booking" value={b.status} /> <StatusBadge kind="payment" value={b.paymentStatus} /></span>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Detail jadwal</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <p><span className="text-muted-foreground">Tanggal</span><br /><strong>{formatDate(b.startsAt, b.timezone)}</strong></p>
              <p><span className="text-muted-foreground">Jam</span><br /><strong>{formatTimeRange(b.startsAt, b.endsAt, b.timezone)}</strong></p>
              <p><span className="text-muted-foreground">Lokasi</span><br /><strong className="flex items-start gap-1"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" />{b.branch.name}{b.branch.address ? ` — ${b.branch.address}` : ""}</strong></p>
              <p><span className="text-muted-foreground">Staf / jumlah orang</span><br /><strong>{b.staff ?? "Ditentukan bisnis"} · {b.partySize} orang</strong></p>
              {b.business.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-primary" />{b.business.phone}</p>}
              {b.notes && <p className="sm:col-span-2"><span className="text-muted-foreground">Catatan Anda</span><br />{b.notes}</p>}
              {b.cancelReason && <p className="sm:col-span-2 text-destructive">Alasan pembatalan: {b.cancelReason}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Rincian pembayaran</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="divide-y divide-border rounded-xl border border-border">
                {b.items.map((i) => <div key={i.id} className="flex justify-between p-3"><span>{i.name} × {i.quantity}</span><span>{formatRupiah(i.unitPrice * i.quantity)}</span></div>)}
                {b.discountAmount > 0 && <div className="flex justify-between p-3 text-success"><span>Diskon {b.coupon ? `(${b.coupon})` : ""}</span><span>− {formatRupiah(b.discountAmount)}</span></div>}
                <div className="flex justify-between p-3 font-bold"><span>Total</span><span>{formatRupiah(b.totalAmount)}</span></div>
                <div className="flex justify-between p-3"><span className="text-muted-foreground">Sudah dibayar</span><span>{formatRupiah(b.paidAmount)}</span></div>
                {b.refundedAmount > 0 && <div className="flex justify-between p-3"><span className="text-muted-foreground">Direfund</span><span>{formatRupiah(b.refundedAmount)}</span></div>}
              </div>
              {b.payments.length > 0 && <ul className="space-y-1.5 text-xs text-muted-foreground">{b.payments.map((p) => <li key={p.id} className="flex items-center justify-between"><span>{formatDateTime(p.createdAt, b.timezone)} · {p.type}</span><span className="flex items-center gap-2">{formatRupiah(p.amount)} <StatusBadge kind="paymentRecord" value={p.status} /></span></li>)}</ul>}
              <div className="flex flex-wrap gap-2">
                {b.status === "PENDING" && b.requiredPayment > b.paidAmount && <QuickAction intent="pay" variant="default" size="default"><Wallet /> Bayar sekarang</QuickAction>}
                {balance > 0 && active && <QuickAction intent="pay-balance" variant="outline" size="default">Lunasi sisa {formatRupiah(balance)}</QuickAction>}
                {b.invoices.map((i) => <a key={i.id} href={`/api/resources/invoice/${i.id}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}><FileText /> {i.number}</a>)}
              </div>
            </CardContent>
          </Card>

          {b.status === "COMPLETED" && (
            <Card>
              <CardHeader><CardTitle>Ulasan Anda</CardTitle></CardHeader>
              <CardContent>
                {b.review ? (
                  <div className="space-y-1"><p className="flex items-center gap-1">{Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`size-5 ${i < b.review!.rating ? "fill-warning text-warning" : "text-muted-foreground/40"}`} />)}</p>{b.review.comment && <p className="text-sm">{b.review.comment}</p>}</div>
                ) : (
                  <FormDialog trigger={<Button><Star /> Beri ulasan</Button>} title="Beri ulasan" intent="review" submitLabel="Kirim ulasan">
                    <Field label="Rating" name="rating"><Select defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)} ({n})</option>)}</Select></Field>
                    <Field label="Komentar" name="comment"><Textarea rows={4} maxLength={1000} placeholder="Ceritakan pengalaman Anda…" /></Field>
                  </FormDialog>
                )}
              </CardContent>
            </Card>
          )}

          <Card><CardHeader><CardTitle>Riwayat status</CardTitle></CardHeader><CardContent><StatusTimeline items={b.history} timezone={b.timezone} /></CardContent></Card>
        </div>

        <aside className="space-y-4">
          {active && <QrCard token={b.qrToken} reference={b.reference} />}
          {(canReschedule || canCancel) && (
            <Card className="space-y-3 p-5">
              <p className="font-semibold">Kelola booking</p>
              {canReschedule && (
                <FormDialog wide trigger={<Button variant="outline" className="w-full"><CalendarClock /> Ubah jadwal</Button>} title="Ubah jadwal" description={`Sisa kesempatan ubah jadwal terbatas (sudah ${b.rescheduleCount}×).`} intent="reschedule" submitLabel="Simpan jadwal baru">
                  <RescheduleFields b={b} />
                </FormDialog>
              )}
              {canCancel && (
                <FormDialog trigger={<Button variant="outline" className="w-full text-destructive">Batalkan booking</Button>} title="Batalkan booking?" description={refundPercentIfCancelNow != null ? `Jika dibatalkan sekarang, refund ${refundPercentIfCancelNow}% dari pembayaran sesuai kebijakan bisnis.` : "Tindakan ini tidak dapat dibatalkan."} intent="cancel" submitLabel="Ya, batalkan" destructive>
                  <Field label="Alasan (opsional)" name="reason"><Textarea rows={3} maxLength={300} /></Field>
                </FormDialog>
              )}
            </Card>
          )}
          {policy && <Card className="p-5 text-sm"><p className="mb-1 font-semibold">Kebijakan bisnis</p><p className="whitespace-pre-line text-muted-foreground">{policy}</p></Card>}
          <Link to={`/booking/${b.business.slug}`} className={buttonVariants({ variant: "ghost", className: "w-full" })}>Pesan lagi di {b.business.name}</Link>
        </aside>
      </div>
    </>
  );
}
