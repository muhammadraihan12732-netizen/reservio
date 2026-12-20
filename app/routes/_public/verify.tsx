import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CircleAlert, ShieldCheck } from "lucide-react";
import { Card } from "~/components/ui/card";
import { StatusBadge } from "~/components/shared/status-badge";
import { buttonVariants } from "~/components/ui/button";
import { clientIp, rateLimit } from "~/lib/rate-limit.server";
import { verifyByQr } from "~/modules/bookings/bookings.server";
import { formatDateTime } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Verifikasi Booking — Reservio" }, { name: "robots", content: "noindex" }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  if (!rateLimit(`verify:${clientIp(request)}`, { limit: 60, windowMs: 60_000 }).ok) throw new Response("Terlalu banyak permintaan", { status: 429 });
  const token = params.token ?? "";
  const b = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await verifyByQr(token) : null;
  return json({ booking: b && { ...b, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString() } });
}

export default function Verify() {
  const { booking: b } = useLoaderData<typeof loader>();
  if (!b) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-destructive/15 text-destructive"><CircleAlert className="size-8" /></span>
        <h1 className="text-2xl font-bold">Kode tidak dikenali</h1>
        <p className="text-sm text-muted-foreground">Kode QR ini tidak cocok dengan booking mana pun.</p>
        <Link to="/" className={buttonVariants({ variant: "outline" })}>Ke beranda</Link>
      </div>
    );
  }
  const valid = ["CONFIRMED", "CHECKED_IN", "COMPLETED"].includes(b.status);
  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="space-y-5 p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className={`flex size-14 items-center justify-center rounded-2xl ${valid ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}><ShieldCheck className="size-7" /></span>
          <h1 className="text-xl font-bold">{valid ? "Booking valid" : "Booking belum aktif"}</h1>
          <StatusBadge kind="booking" value={b.status} />
        </div>
        <dl className="space-y-3 text-sm">
          {([["Referensi", b.reference], ["Bisnis", `${b.business.name} · ${b.branch.name}`], ["Layanan", b.items.map((i) => i.name).join(", ")], ["Jadwal", formatDateTime(b.startsAt, b.timezone)], ["Atas nama", b.customerName], ["Jumlah orang", String(b.partySize)]] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-border/60 pb-2 last:border-0"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
