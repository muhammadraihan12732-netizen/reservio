import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { CalendarDays, Clock, CreditCard, MapPin, ShieldCheck, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { StepIndicator } from "~/components/booking/step-indicator";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { ConfirmDialog } from "~/components/shared/form-dialog";
import { requireUser } from "~/lib/auth.server";
import { assertSameOrigin } from "~/lib/validation/form.server";
import { fail, zId } from "~/lib/validation/common";
import { redirectWithFlash } from "~/lib/flash.server";
import { BookingError, cancelBooking, getCustomerBooking } from "~/modules/bookings/bookings.server";
import { PaymentError, startBookingPayment, syncPendingPayments } from "~/modules/payments/payments.server";
import { formatDate, formatRupiah, formatTimeRange } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Pembayaran — Reservio" }];

async function load(request: Request, params: LoaderFunctionArgs["params"]) {
  const user = await requireUser(request);
  const id = zId.safeParse(params.bookingId);
  if (!id.success) throw new Response("Booking tidak ditemukan.", { status: 404 });
  try {
    const booking = await getCustomerBooking(user.id, id.data);
    if (booking.business.slug !== params.slug) throw new Response("Booking tidak ditemukan.", { status: 404 });
    return { user, booking };
  } catch (e) {
    if (e instanceof BookingError) throw new Response("Booking tidak ditemukan.", { status: 404 });
    throw e;
  }
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const first = await load(request, params);
  // Tarik status terbaru dari gateway (jika webhook terlambat) sebelum memutuskan tampilan.
  if (first.booking.status === "PENDING") await syncPendingPayments(first.booking.id).catch(() => undefined);
  const { booking: b } = await load(request, params);
  if (b.status !== "PENDING") throw redirect(`/booking/${params.slug}/result?booking=${b.id}`);
  const pendingPayment = b.payments.find((p) => p.status === "PENDING" && p.checkoutUrl);
  return json({
    now: Date.now(),
    booking: {
      id: b.id, reference: b.reference, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), timezone: b.timezone, expiresAt: b.expiresAt?.toISOString() ?? null,
      totalAmount: b.totalAmount, discountAmount: b.discountAmount, requiredPayment: b.requiredPayment, paidAmount: b.paidAmount, partySize: b.partySize,
      business: b.business.name, slug: b.business.slug, branch: b.branch.name, items: b.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })), staff: b.staff?.user.profile?.fullName ?? null,
    },
    hasPendingPayment: !!pendingPayment,
  });
}

const schema = z.object({ intent: z.enum(["pay", "cancel"]), reason: z.string().trim().max(300).optional() });

export async function action({ request, params }: ActionFunctionArgs) {
  assertSameOrigin(request);
  const { user, booking } = await load(request, params);
  const parsed = schema.safeParse(Object.fromEntries(await request.formData()));
  if (!parsed.success) return json(fail("Permintaan tidak valid."), { status: 400 });
  try {
    if (parsed.data.intent === "cancel") {
      await cancelBooking(booking.id, { kind: "customer", userId: user.id }, parsed.data.reason || "Dibatalkan pelanggan sebelum pembayaran");
      return redirectWithFlash(`/booking/${params.slug}`, { type: "info", message: "Booking dibatalkan." });
    }
    const { url } = await startBookingPayment(user.id, booking.id, "required");
    return redirect(url);
  } catch (e) {
    if (e instanceof PaymentError || e instanceof BookingError) return json(fail(e.message), { status: 400 });
    throw e;
  }
}

function Countdown({ to, now }: { to: string | null; now: number }) {
  const [left, setLeft] = useState(to ? Math.max(0, new Date(to).getTime() - now) : 0);
  useEffect(() => {
    if (!to) return;
    const end = new Date(to).getTime();
    const t = setInterval(() => setLeft(Math.max(0, end - Date.now())), 1000);
    return () => clearInterval(t);
  }, [to]);
  if (!to) return null;
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  return <span role="timer" aria-live="off" className="tabular-nums">{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}</span>;
}

export default function Checkout() {
  const { booking: b, now, hasPendingPayment } = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const nav = useNavigation();
  const paying = nav.state !== "idle" && nav.formData?.get("intent") === "pay";
  const due = b.requiredPayment - b.paidAmount;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <StepIndicator steps={["Pilih jadwal", "Pembayaran", "Selesai"]} current={1} />
      {b.expiresAt && (
        <div className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning"><Timer className="size-5 shrink-0" /><p>Selesaikan pembayaran dalam <strong><Countdown to={b.expiresAt} now={now} /></strong>. Setelah itu slot dilepas otomatis.</p></div>
      )}
      <Card>
        <CardHeader><CardTitle>Ringkasan booking</CardTitle><p className="text-sm text-muted-foreground">{b.business} · Ref <span className="font-mono">{b.reference}</span></p></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <p className="flex items-center gap-2"><CalendarDays className="size-4 text-primary" />{formatDate(b.startsAt, b.timezone)}</p>
            <p className="flex items-center gap-2"><Clock className="size-4 text-primary" />{formatTimeRange(b.startsAt, b.endsAt, b.timezone)}</p>
            <p className="flex items-center gap-2"><MapPin className="size-4 text-primary" />{b.branch}</p>
            {b.staff && <p className="text-muted-foreground">Staf: {b.staff}</p>}
          </div>
          <div className="divide-y divide-border rounded-xl border border-border text-sm">
            {b.items.map((i) => <div key={i.id} className="flex justify-between p-3"><span>{i.name} × {i.quantity}</span><span>{formatRupiah(i.unitPrice * i.quantity)}</span></div>)}
            {b.discountAmount > 0 && <div className="flex justify-between p-3 text-success"><span>Diskon</span><span>− {formatRupiah(b.discountAmount)}</span></div>}
            <div className="flex justify-between p-3 font-bold"><span>Total</span><span>{formatRupiah(b.totalAmount)}</span></div>
          </div>
          <div className="rounded-xl bg-primary/10 p-4"><div className="flex items-center justify-between"><span className="font-medium">Bayar sekarang</span><span className="text-2xl font-extrabold">{formatRupiah(due)}</span></div>
            {b.totalAmount > b.requiredPayment && <p className="mt-1 text-xs text-muted-foreground">Sisa {formatRupiah(b.totalAmount - b.requiredPayment)} dibayar di lokasi.</p>}</div>
          {data && !data.ok && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{data.error}</p>}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Form method="post" className="flex-1"><input type="hidden" name="intent" value="pay" />
              <Button type="submit" size="lg" className="w-full" loading={paying}><CreditCard /> {hasPendingPayment ? "Lanjutkan pembayaran" : "Bayar sekarang"}</Button>
            </Form>
            <ConfirmDialog trigger={<Button type="button" variant="outline" size="lg">Batalkan booking</Button>} title="Batalkan booking ini?" description="Slot akan dilepas dan booking tidak dapat dipulihkan." intent="cancel" confirmLabel="Ya, batalkan" action="" />
          </div>
          <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Pembayaran diproses aman melalui gateway pembayaran terverifikasi.</p>
        </CardContent>
      </Card>
    </div>
  );
}
