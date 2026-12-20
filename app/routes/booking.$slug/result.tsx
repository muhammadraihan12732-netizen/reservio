import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData, useRevalidator } from "@remix-run/react";
import { CircleCheck, CircleX, Hourglass, MapPin, CalendarDays } from "lucide-react";
import { useEffect } from "react";
import { QrCard } from "~/components/booking/qr-card";
import { StepIndicator } from "~/components/booking/step-indicator";
import { StatusTimeline } from "~/components/booking/status-timeline";
import { buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { requireUser } from "~/lib/auth.server";
import { zId } from "~/lib/validation/common";
import { BookingError, getCustomerBooking } from "~/modules/bookings/bookings.server";
import { syncPendingPayments } from "~/modules/payments/payments.server";
import { formatDate, formatRupiah, formatTimeRange } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Status Booking — Reservio" }, { name: "robots", content: "noindex" }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const id = zId.safeParse(new URL(request.url).searchParams.get("booking"));
  if (!id.success) throw new Response("Booking tidak ditemukan.", { status: 404 });
  try {
    let b = await getCustomerBooking(user.id, id.data);
    if (b.business.slug !== params.slug) throw new Response("Booking tidak ditemukan.", { status: 404 });
    if (b.status === "PENDING" && b.payments.some((p) => p.status === "PENDING")) {
      await syncPendingPayments(b.id).catch(() => undefined);
      b = await getCustomerBooking(user.id, id.data);
    }
    const awaitingGateway = b.status === "PENDING" && b.payments.some((p) => p.status === "PENDING");
    return json({
      awaitingGateway,
      booking: {
        id: b.id, reference: b.reference, qrToken: b.qrToken, status: b.status, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), timezone: b.timezone,
        totalAmount: b.totalAmount, paidAmount: b.paidAmount, requiredPayment: b.requiredPayment, business: b.business.name, slug: b.business.slug, branch: b.branch.name, items: b.items.map((i) => i.name),
        history: b.history.map((h) => ({ id: h.id, toStatus: h.toStatus, note: h.note, createdAt: h.createdAt.toISOString() })),
      },
    });
  } catch (e) {
    if (e instanceof BookingError) throw new Response("Booking tidak ditemukan.", { status: 404 });
    throw e;
  }
}

export default function Result() {
  const { booking: b, awaitingGateway } = useLoaderData<typeof loader>();
  const rev = useRevalidator();
  useEffect(() => {
    if (!awaitingGateway) return;
    const t = setInterval(() => { if (rev.state === "idle") rev.revalidate(); }, 4000);
    return () => clearInterval(t);
  }, [awaitingGateway, rev]);

  const ok = ["CONFIRMED", "CHECKED_IN", "COMPLETED"].includes(b.status);
  const failed = ["CANCELLED", "EXPIRED", "NO_SHOW"].includes(b.status);
  const Icon = ok ? CircleCheck : failed ? CircleX : Hourglass;
  const tone = ok ? "bg-success/15 text-success" : failed ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning";
  const title = ok ? "Booking berhasil!" : failed ? (b.status === "EXPIRED" ? "Waktu pembayaran habis" : "Booking tidak aktif") : awaitingGateway ? "Menunggu konfirmasi pembayaran" : b.requiredPayment > b.paidAmount ? "Menunggu pembayaran" : "Menunggu konfirmasi bisnis";
  const text = ok ? "Kami telah mengirim detail ke email Anda. Tunjukkan kode QR saat tiba." : failed ? "Slot telah dilepas. Anda dapat membuat booking baru." : awaitingGateway ? "Halaman ini diperbarui otomatis begitu pembayaran Anda terverifikasi." : b.requiredPayment > b.paidAmount ? "Selesaikan pembayaran agar slot Anda terkunci." : "Bisnis akan segera mengonfirmasi booking Anda.";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <StepIndicator steps={["Pilih jadwal", "Pembayaran", "Selesai"]} current={ok || failed ? 3 : 2} />
      <Card className="space-y-6 p-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <span className={`flex size-16 items-center justify-center rounded-2xl ${tone}`}><Icon className={`size-8 ${awaitingGateway ? "animate-pulse" : ""}`} /></span>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="max-w-md text-sm text-muted-foreground">{text}</p>
        </div>
        <div className="grid gap-3 rounded-xl border border-border bg-background/40 p-4 text-left text-sm sm:grid-cols-2">
          <p className="sm:col-span-2 font-semibold">{b.items.join(", ")} · {b.business}</p>
          <p className="flex items-center gap-2"><CalendarDays className="size-4 text-primary" />{formatDate(b.startsAt, b.timezone)}, {formatTimeRange(b.startsAt, b.endsAt, b.timezone)}</p>
          <p className="flex items-center gap-2"><MapPin className="size-4 text-primary" />{b.branch}</p>
          <p className="text-muted-foreground">Total {formatRupiah(b.totalAmount)} · dibayar {formatRupiah(b.paidAmount)}</p>
        </div>
        {ok && <div className="mx-auto"><QrCard token={b.qrToken} reference={b.reference} /></div>}
        <div className="flex flex-wrap justify-center gap-3">
          <Link to={`/account/bookings/${b.id}`} className={buttonVariants()}>Lihat detail booking</Link>
          {b.status === "PENDING" && b.requiredPayment > b.paidAmount && !awaitingGateway && <Link to={`/booking/${b.slug}/checkout/${b.id}`} className={buttonVariants({ variant: "outline" })}>Lanjut bayar</Link>}
          <Link to={`/booking/${b.slug}`} className={buttonVariants({ variant: "outline" })}>Pesan lagi</Link>
        </div>
      </Card>
      <Card className="p-5"><h2 className="mb-4 font-semibold">Riwayat status</h2><StatusTimeline items={b.history} timezone={b.timezone} /></Card>
    </div>
  );
}
