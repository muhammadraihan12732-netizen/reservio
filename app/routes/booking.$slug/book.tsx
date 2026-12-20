import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useActionData, useFetcher, useLoaderData, useLocation, useNavigation } from "@remix-run/react";
import { Clock, Tag, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { SlotPicker } from "~/components/booking/slot-picker";
import { PriceSummary } from "~/components/booking/price-summary";
import { StepIndicator } from "~/components/booking/step-indicator";
import { Avatar } from "~/components/ui/avatar";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input, Select, Textarea } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Field } from "~/components/shared/form";
import { getUser, requireUser } from "~/lib/auth.server";
import { db } from "~/lib/db.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail, emptyToUndefined, zId, zIsoDateTime, zOptionalText } from "~/lib/validation/common";
import { createOnlineBooking, BookingError, previewQuote } from "~/modules/bookings/bookings.server";
import { getPublicService } from "~/modules/services/services.server";
import { listBookableStaff } from "~/modules/availability/availability.server";
import { PlanLimitError } from "~/modules/subscriptions/subscriptions.server";
import { formatDuration, formatRupiah } from "~/lib/utils/format";
import type { PriceQuote, SlotDTO } from "~/types";

export const meta: MetaFunction = () => [{ title: "Pesan Layanan — Reservio" }];

async function loadBusiness(slug: string | undefined) {
  const b = await db.business.findFirst({
    where: { slug: slug ?? "", status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true, slug: true, timezone: true, settings: { select: { maxAdvanceDays: true, bookingExpiryMin: true, cancellationWindowHours: true, policyText: true } }, branches: { where: { isActive: true, deletedAt: null }, select: { id: true, name: true, city: true, isMain: true }, orderBy: [{ isMain: "desc" }, { name: "asc" }] } },
  });
  if (!b) throw new Response("Bisnis tidak ditemukan.", { status: 404 });
  return b;
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const [business, user] = await Promise.all([loadBusiness(params.slug), getUser(request)]);
  const service = await getPublicService(business.id, params.serviceId ?? "");
  if (!service) throw new Response("Layanan tidak ditemukan.", { status: 404 });

  const linked = new Set(service.branchLinks.map((l) => l.branchId));
  const branches = business.branches.filter((br) => linked.size === 0 || linked.has(br.id));
  if (branches.length === 0) throw new Response("Layanan ini belum tersedia di cabang mana pun.", { status: 404 });

  const branchId = branches[0]!.id;
  const staffEntries = await Promise.all(branches.map(async (b) => [b.id, service.requiresStaff ? await listBookableStaff(business.id, b.id, service.id) : []] as const));
  const staffByBranch = Object.fromEntries(staffEntries);

  return json({
    business: { id: business.id, name: business.name, slug: business.slug, timezone: business.timezone, maxAdvanceDays: business.settings?.maxAdvanceDays ?? 60, expiryMin: business.settings?.bookingExpiryMin ?? 30, cancellationWindowHours: business.settings?.cancellationWindowHours ?? 0, policyText: business.settings?.policyText ?? null },
    service: { id: service.id, name: service.name, description: service.description, price: service.price, discountPrice: service.discountPrice, durationMin: service.durationMin, capacity: service.capacity, maxPartySize: service.maxPartySize, paymentMode: service.paymentMode, depositType: service.depositType, depositValue: service.depositValue, imageUrl: service.imageUrl },
    branches: branches.map((b) => ({ id: b.id, name: b.name, city: b.city })),
    branchId,
    staffByBranch,
    loggedIn: !!user,
  });
}

const createSchema = z.object({
  intent: z.literal("create"),
  branchId: zId,
  staffId: z.preprocess(emptyToUndefined, zId.optional()),
  startsAt: zIsoDateTime,
  partySize: z.coerce.number().int().min(1).max(100).default(1),
  couponCode: z.preprocess(emptyToUndefined, z.string().trim().max(40).optional()),
  notes: zOptionalText(500),
});
const quoteSchema = z.object({ intent: z.literal("quote"), partySize: z.coerce.number().int().min(1).max(100).default(1), couponCode: z.preprocess(emptyToUndefined, z.string().trim().max(40).optional()) });

export async function action({ request, params }: ActionFunctionArgs) {
  const parsed = await parseForm(request, z.discriminatedUnion("intent", [createSchema, quoteSchema]));
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const business = await loadBusiness(params.slug);
  const serviceId = zId.safeParse(params.serviceId);
  if (!serviceId.success) throw new Response("Layanan tidak ditemukan.", { status: 404 });
  const d = parsed.data;

  try {
    if (d.intent === "quote") {
      const q = await previewQuote(business.id, serviceId.data, d.partySize, d.couponCode);
      return json({ ok: true as const, quote: q.quote as PriceQuote, couponError: q.couponError ?? null });
    }
    const user = await requireUser(request);
    // businessId berasal dari slug (bukan dari input pengguna); cabang divalidasi di dalam transaksi.
    const booking = await createOnlineBooking(
      { businessId: business.id, branchId: d.branchId, serviceId: serviceId.data, staffId: d.staffId ?? null, startsAt: new Date(d.startsAt), partySize: d.partySize, couponCode: d.couponCode, notes: d.notes },
      { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone },
    );
    if (booking.status === "PENDING" && booking.requiredPayment > 0) throw redirect(`/booking/${business.slug}/checkout/${booking.id}`);
    throw redirect(`/booking/${business.slug}/result?booking=${booking.id}`);
  } catch (e) {
    if (e instanceof BookingError || e instanceof PlanLimitError) return json({ ...fail(e.message), code: e instanceof BookingError ? e.code : undefined }, { status: e instanceof BookingError && e.code === "SLOT_TAKEN" ? 409 : 400 });
    throw e;
  }
}

export default function BookService() {
  const { business, service, branches, branchId: initialBranch, staffByBranch, loggedIn } = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const nav = useNavigation();
  const location = useLocation();
  const quoteFetcher = useFetcher<typeof action>();

  const [branchId, setBranchId] = useState(initialBranch);
  const [staffId, setStaffId] = useState("");
  const [partySize, setPartySize] = useState(1);
  const [coupon, setCoupon] = useState("");
  const [slot, setSlot] = useState<SlotDTO | null>(null);
  const staffList = staffByBranch[branchId] ?? [];
  const unit = service.discountPrice ?? service.price;
  const base = unit * partySize;
  const quoteData = quoteFetcher.data && "quote" in quoteFetcher.data ? quoteFetcher.data : null;
  const live: PriceQuote | null = quoteData ? quoteData.quote : null;
  const fallback: PriceQuote = { unitPrice: unit, quantity: partySize, subtotal: base, discount: 0, total: base, requiredNow: service.paymentMode === "FULL" ? base : 0, balanceDue: 0, paymentMode: service.paymentMode === "FULL" ? "FULL" : "NONE" };
  const quote = live ?? fallback;
  const pending = nav.state !== "idle";
  const error = data && !data.ok && "error" in data ? data.error : null;

  // Ambil ulang harga dari server saat jumlah orang / kupon berubah (server adalah sumber harga yang sah).
  useEffect(() => {
    const t = setTimeout(() => {
      const fd = new FormData();
      fd.set("intent", "quote"); fd.set("partySize", String(partySize)); if (coupon) fd.set("couponCode", coupon);
      quoteFetcher.submit(fd, { method: "post" });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partySize, coupon]);

  return (
    <div className="space-y-6">
      <StepIndicator steps={["Pilih jadwal", "Pembayaran", "Selesai"]} current={0} />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Form method="post" className="space-y-6" id="booking-form">
          <input type="hidden" name="intent" value="create" />
          <input type="hidden" name="startsAt" value={slot?.startsAt ?? ""} />
          <input type="hidden" name="staffId" value={staffId} />
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="partySize" value={partySize} />
          <input type="hidden" name="couponCode" value={quoteData?.couponError ? "" : coupon} />

          <Card>
            <CardHeader><CardTitle>1. Pilih detail</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {branches.length > 1 && (
                <Field label="Cabang" name="branch-select"><Select value={branchId} onChange={(e) => { setBranchId(e.target.value); setStaffId(""); setSlot(null); }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city ? ` — ${b.city}` : ""}</option>)}</Select></Field>
              )}
              {staffList.length > 0 && (
                <Field label="Staf" name="staff-select" hint="Pilih 'Siapa saja' agar sistem memilihkan staf yang tersedia."><Select value={staffId} onChange={(e) => { setStaffId(e.target.value); setSlot(null); }}><option value="">Siapa saja yang tersedia</option>{staffList.map((s) => <option key={s.id} value={s.id}>{s.name}{s.title ? ` — ${s.title}` : ""}</option>)}</Select></Field>
              )}
              {service.maxPartySize > 1 && (
                <Field label="Jumlah orang" name="party-select"><Input type="number" min={1} max={service.maxPartySize} value={partySize} onChange={(e) => { setPartySize(Math.min(service.maxPartySize, Math.max(1, Number(e.target.value) || 1))); setSlot(null); }} /></Field>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>2. Pilih tanggal & jam</CardTitle><p className="text-xs text-muted-foreground">Zona waktu: {business.timezone}</p></CardHeader>
            <CardContent>
              <SlotPicker businessId={business.id} branchId={branchId} serviceId={service.id} staffId={staffId} partySize={partySize} timezone={business.timezone} maxAdvanceDays={business.maxAdvanceDays} value={slot} onChange={setSlot} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>3. Catatan & kupon</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="couponInput">Kode kupon (opsional)</Label>
                <div className="relative"><Tag className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="couponInput" className="pl-9 uppercase" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="MISAL: HEMAT10" maxLength={40} /></div>
                {quoteData?.couponError && <p role="alert" className="text-xs font-medium text-destructive">{quoteData.couponError}</p>}
                {quote.discount > 0 && <p className="text-xs font-medium text-success">Kupon diterapkan: hemat {formatRupiah(quote.discount)}</p>}
              </div>
              <Field label="Catatan untuk bisnis" name="notes"><Textarea rows={3} maxLength={500} placeholder="Mis. alergi, permintaan khusus…" /></Field>
            </CardContent>
          </Card>
        </Form>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Card className="space-y-4 p-5">
            <div className="flex gap-3">
              {service.imageUrl && <img src={service.imageUrl} alt="" className="size-16 rounded-xl object-cover" />}
              <div className="min-w-0"><p className="text-xs text-muted-foreground">{business.name}</p><p className="font-semibold leading-tight">{service.name}</p>
                <p className="mt-1 flex items-center gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Clock className="size-3.5" />{formatDuration(service.durationMin)}</span>{partySize > 1 && <span className="flex items-center gap-1"><Users className="size-3.5" />{partySize} orang</span>}</p></div>
            </div>
            {staffId && <p className="flex items-center gap-2 text-sm"><Avatar name={staffList.find((s) => s.id === staffId)?.name ?? "S"} className="size-6" />{staffList.find((s) => s.id === staffId)?.name}</p>}
            <PriceSummary quote={quote} />
            {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
            {loggedIn ? (
              <Button type="submit" form="booking-form" size="lg" className="w-full" disabled={!slot} loading={pending && nav.formData?.get("intent") === "create"}>{slot ? (quote.requiredNow > 0 ? "Lanjut ke pembayaran" : "Konfirmasi booking") : "Pilih jam terlebih dahulu"}</Button>
            ) : (
              <Link to={`/login?redirectTo=${encodeURIComponent(location.pathname)}`} className={buttonVariants({ size: "lg", className: "w-full" })}>Masuk untuk memesan</Link>
            )}
            {business.expiryMin > 0 && quote.requiredNow > 0 && <p className="text-center text-xs text-muted-foreground">Slot ditahan {business.expiryMin} menit untuk menyelesaikan pembayaran.</p>}
            {business.cancellationWindowHours > 0 && <p className="text-center text-xs text-muted-foreground">Batal/ubah jadwal maks. {business.cancellationWindowHours} jam sebelumnya.</p>}
          </Card>
        </aside>
      </div>
    </div>
  );
}
