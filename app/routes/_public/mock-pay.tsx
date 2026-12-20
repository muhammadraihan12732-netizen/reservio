import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useLoaderData, useNavigation } from "@remix-run/react";
import { FlaskConical } from "lucide-react";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { db } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { requireUser } from "~/lib/auth.server";
import { assertSameOrigin } from "~/lib/validation/form.server";
import { redirectWithFlash } from "~/lib/flash.server";
import { simulateMockPayment, PaymentError } from "~/modules/payments/payments.server";
import { formatRupiah } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Simulasi Pembayaran — Reservio" }, { name: "robots", content: "noindex" }];

async function loadPayment(orderId: string, userId: string) {
  if (env.isProd) throw new Response("Tidak ditemukan", { status: 404 });
  const p = await db.payment.findUnique({ where: { providerOrderId: orderId }, include: { booking: { select: { id: true, reference: true, userId: true, business: { select: { slug: true, name: true } } } } } });
  if (!p || p.provider !== "MOCK" || !p.booking || p.booking.userId !== userId) throw new Response("Tidak ditemukan", { status: 404 });
  return p;
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const p = await loadPayment(params.orderId ?? "", user.id);
  return json({ orderId: p.providerOrderId, amount: p.amount, status: p.status, reference: p.booking!.reference, business: p.booking!.business.name });
}

export async function action({ request, params }: ActionFunctionArgs) {
  assertSameOrigin(request);
  const user = await requireUser(request);
  const p = await loadPayment(params.orderId ?? "", user.id);
  const outcome = z.enum(["settlement", "deny", "expire", "cancel"]).safeParse((await request.formData()).get("outcome"));
  if (!outcome.success) throw new Response("Pilihan tidak valid", { status: 400 });
  try {
    await simulateMockPayment(p.providerOrderId, outcome.data);
  } catch (e) {
    if (e instanceof PaymentError) return redirectWithFlash(`/booking/${p.booking!.business.slug}/checkout/${p.booking!.id}`, { type: "error", message: e.message });
    throw e;
  }
  return redirect(`/booking/${p.booking!.business.slug}/result?booking=${p.booking!.id}`);
}

export default function MockPay() {
  const d = useLoaderData<typeof loader>();
  const nav = useNavigation();
  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="space-y-6 p-6">
        <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-xl bg-warning/15 text-warning"><FlaskConical className="size-5" /></span><div><h1 className="text-lg font-bold">Gateway simulasi</h1><p className="text-xs text-muted-foreground">Khusus development — tidak aktif di production.</p></div></div>
        <div className="rounded-xl border border-border bg-background/40 p-4 text-center"><p className="text-sm text-muted-foreground">{d.business} · {d.reference}</p><p className="mt-1 text-3xl font-extrabold">{formatRupiah(d.amount)}</p></div>
        <Form method="post" className="grid gap-2">
          <Button type="submit" name="outcome" value="settlement" loading={nav.state !== "idle"} size="lg">Bayar (berhasil)</Button>
          <Button type="submit" name="outcome" value="deny" variant="outline">Tolak pembayaran</Button>
          <Button type="submit" name="outcome" value="expire" variant="outline">Kedaluwarsakan</Button>
          <Button type="submit" name="outcome" value="cancel" variant="ghost">Batalkan</Button>
        </Form>
      </Card>
    </div>
  );
}
