import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CalendarCheck, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { SlotPicker } from "~/components/booking/slot-picker";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "~/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { Field } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { db } from "~/lib/db.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { emptyToUndefined, zCheckbox, zEmail, zId, zIsoDateTime, zName, zOptionalPhone, zOptionalText, zPage } from "~/lib/validation/common";
import { BOOKING_STATUS, PAYMENT_STATUS } from "~/lib/constants/enums";
import { buildBookingWhere, bookingListInclude, createManualBooking } from "~/modules/bookings/bookings.server";
import { listServices } from "~/modules/services/services.server";
import { listBranches } from "~/modules/branches/branches.server";
import { listStaff } from "~/modules/staff/staff.server";
import { pageMeta } from "~/lib/utils/pagination";
import { formatDate, formatRupiah, formatTime } from "~/lib/utils/format";
import type { SlotDTO } from "~/types";

export const meta: MetaFunction = () => [{ title: "Booking — Reservio" }];

const opt = <T extends z.ZodTypeAny>(s: T) => z.preprocess(emptyToUndefined, s.optional());

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "booking:read");
  const sp = new URL(request.url).searchParams;
  const onlyOwn = !ctx.can("booking:manage");
  const page = zPage.parse(sp.get("page") ?? 1);
  const dateOk = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const from = dateOk(sp.get("from")), to = dateOk(sp.get("to"));
  const where = buildBookingWhere(ctx.businessId, {
    q: sp.get("q")?.trim().slice(0, 80) || undefined, status: sp.get("status") || undefined, paymentStatus: sp.get("payment") || undefined, branchId: sp.get("branch") || undefined,
    staffId: sp.get("staff") || undefined, scope: (["upcoming", "today", "past"] as const).find((s) => s === sp.get("scope")),
    from: from ? new Date(`${from}T00:00:00${offset(ctx.timezone)}`) : undefined, to: to ? new Date(new Date(`${to}T00:00:00${offset(ctx.timezone)}`).getTime() + 86_400_000) : undefined,
  }, onlyOwn ? ctx.staffProfileId ?? "00000000-0000-0000-0000-000000000000" : null);
  const pageSize = 20;
  const canCreate = ctx.can("booking:create");
  const [items, total, services, branches, staff] = await Promise.all([
    db.booking.findMany({ where, orderBy: { startsAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: bookingListInclude }),
    db.booking.count({ where }),
    canCreate ? listServices(ctx.businessId, { includeInactive: false }) : Promise.resolve([]),
    listBranches(ctx.businessId),
    ctx.can("staff:read") || canCreate ? listStaff(ctx.businessId) : Promise.resolve([]),
  ]);
  return json({
    timezone: ctx.timezone, canCreate, businessId: ctx.businessId, pagination: pageMeta(page, pageSize, total),
    items: items.map((b) => ({ id: b.id, reference: b.reference, startsAt: b.startsAt.toISOString(), status: b.status, paymentStatus: b.paymentStatus, totalAmount: b.totalAmount, source: b.source, customer: b.customer.name, services: b.items.map((i) => i.name).join(", "), staff: b.staff?.user.profile?.fullName ?? null, branch: b.branch.name })),
    branches: branches.map((b) => ({ id: b.id, name: b.name })),
    staff: staff.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.user.profile?.fullName ?? s.user.email, branchId: s.branchId, serviceIds: s.services.map((x) => x.serviceId) })),
    services: services.map((s) => ({ id: s.id, name: s.name, maxPartySize: s.maxPartySize, branchIds: s.branchLinks.map((l) => l.branchId), price: s.discountPrice ?? s.price })),
  });
}

/** Offset zona waktu bisnis untuk batas tanggal filter (WIB +07:00, WITA +08:00, WIT +09:00). */
function offset(tz: string) { return tz === "Asia/Makassar" ? "+08:00" : tz === "Asia/Jayapura" ? "+09:00" : tz === "Asia/Jakarta" ? "+07:00" : "+00:00"; }

const schema = z.object({
  intent: z.literal("create"),
  serviceId: zId, branchId: zId, staffId: opt(zId), startsAt: zIsoDateTime, partySize: z.coerce.number().int().min(1).max(100).default(1),
  name: zName, email: opt(zEmail), phone: zOptionalPhone, notes: zOptionalText(500), confirmNow: zCheckbox,
});

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "booking:create");
  const parsed = await parseForm(request, schema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const d = parsed.data;
  return safeAction(async () => {
    const b = await createManualBooking(
      { businessId: ctx.businessId, branchId: d.branchId, serviceId: d.serviceId, staffId: d.staffId ?? null, startsAt: new Date(d.startsAt), partySize: d.partySize, notes: d.notes },
      { actorId: ctx.user.id, customer: { name: d.name, email: d.email, phone: d.phone }, confirmNow: d.confirmNow },
    );
    return { ok: true as const, message: `Booking ${b.reference} dibuat.` };
  });
}

type Loader = ReturnType<typeof useLoaderData<typeof loader>>;

function ManualBookingFields({ d }: { d: Loader }) {
  const [serviceId, setServiceId] = useState(d.services[0]?.id ?? "");
  const service = d.services.find((s) => s.id === serviceId);
  const branchOptions = useMemo(() => d.branches.filter((b) => !service || service.branchIds.length === 0 || service.branchIds.includes(b.id)), [d.branches, service]);
  const [branchId, setBranchId] = useState(branchOptions[0]?.id ?? d.branches[0]?.id ?? "");
  const [staffId, setStaffId] = useState("");
  const [party, setParty] = useState(1);
  const [slot, setSlot] = useState<SlotDTO | null>(null);
  const staffOptions = d.staff.filter((s) => (!s.branchId || s.branchId === branchId) && (s.serviceIds.length === 0 || s.serviceIds.includes(serviceId)));
  const effectiveBranch = branchOptions.some((b) => b.id === branchId) ? branchId : branchOptions[0]?.id ?? "";
  if (d.services.length === 0 || d.branches.length === 0) return <p className="text-sm text-muted-foreground">Tambahkan minimal satu cabang dan layanan terlebih dahulu.</p>;
  return (
    <div className="space-y-4">
      <input type="hidden" name="startsAt" value={slot?.startsAt ?? ""} />
      <input type="hidden" name="staffId" value={staffId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Layanan" name="serviceId"><Select value={serviceId} onChange={(e) => { setServiceId(e.target.value); setStaffId(""); setSlot(null); }}>{d.services.map((s) => <option key={s.id} value={s.id}>{s.name} — {formatRupiah(s.price)}</option>)}</Select></Field>
        <Field label="Cabang" name="branchId"><Select value={effectiveBranch} onChange={(e) => { setBranchId(e.target.value); setStaffId(""); setSlot(null); }}>{branchOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        <Field label="Staf" name="staff-ui"><Select value={staffId} onChange={(e) => { setStaffId(e.target.value); setSlot(null); }}><option value="">Otomatis</option>{staffOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        {(service?.maxPartySize ?? 1) > 1 && <Field label="Jumlah orang" name="partySize"><Input type="number" min={1} max={service?.maxPartySize} value={party} onChange={(e) => { setParty(Math.max(1, Number(e.target.value) || 1)); setSlot(null); }} /></Field>}
      </div>
      {(service?.maxPartySize ?? 1) <= 1 && <input type="hidden" name="partySize" value="1" />}
      <SlotPicker businessId={d.businessId} branchId={effectiveBranch} serviceId={serviceId} staffId={staffId} partySize={party} timezone={d.timezone} maxAdvanceDays={365} value={slot} onChange={setSlot} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Nama pelanggan" name="name" required><Input required /></Field>
        <Field label="Email" name="email"><Input type="email" /></Field>
        <Field label="Telepon" name="phone"><Input type="tel" /></Field>
      </div>
      <Field label="Catatan" name="notes"><Textarea rows={2} maxLength={500} /></Field>
      <label className="flex items-center gap-2 text-sm"><Checkbox name="confirmNow" defaultChecked /> Konfirmasi langsung (tanpa menunggu pembayaran online)</label>
      {!slot && <p className="text-xs text-muted-foreground">Pilih jam untuk menyimpan.</p>}
    </div>
  );
}

export default function BusinessBookings() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Booking" description="Semua reservasi dari pelanggan online maupun walk-in."
        actions={d.canCreate && <FormDialog wide trigger={<Button><Plus /> Booking manual</Button>} title="Booking manual / walk-in" description="Slot divalidasi server sama seperti booking online." intent="create" submitLabel="Buat booking"><ManualBookingFields d={d} /></FormDialog>} />
      <Card>
        <FilterBar placeholder="Cari referensi, nama, email, telepon…" filters={[
          { name: "scope", label: "Semua waktu", options: [{ value: "today", label: "Hari ini" }, { value: "upcoming", label: "Mendatang" }, { value: "past", label: "Sudah lewat" }] },
          { name: "status", label: "Semua status", options: Object.entries(BOOKING_STATUS).map(([value, v]) => ({ value, label: v.label })) },
          { name: "payment", label: "Semua pembayaran", options: Object.entries(PAYMENT_STATUS).map(([value, v]) => ({ value, label: v.label })) },
          ...(d.branches.length > 1 ? [{ name: "branch", label: "Semua cabang", options: d.branches.map((b) => ({ value: b.id, label: b.name })) }] : []),
        ]} />
        {d.items.length === 0 ? <EmptyState icon={CalendarCheck} title="Tidak ada booking" description="Ubah filter atau buat booking manual." /> : (
          <div className="overflow-x-auto">
            <Table>
              <THead><TR><TH>Jadwal</TH><TH>Pelanggan</TH><TH>Layanan</TH><TH>Staf</TH><TH>Status</TH><TH>Pembayaran</TH><TH className="text-right">Total</TH></TR></THead>
              <TBody>
                {d.items.map((b) => (
                  <TR key={b.id} className="cursor-pointer">
                    <TD className="whitespace-nowrap"><Link to={b.id} className="font-medium text-primary hover:underline">{formatDate(b.startsAt, d.timezone)}</Link><p className="text-xs text-muted-foreground">{formatTime(b.startsAt, d.timezone)} · {b.reference}</p></TD>
                    <TD>{b.customer}{b.source !== "ONLINE" && <span className="ml-1 text-xs text-muted-foreground">(manual)</span>}</TD>
                    <TD className="max-w-[220px] truncate">{b.services}<p className="text-xs text-muted-foreground">{b.branch}</p></TD>
                    <TD>{b.staff ?? "—"}</TD>
                    <TD><StatusBadge kind="booking" value={b.status} /></TD>
                    <TD><StatusBadge kind="payment" value={b.paymentStatus} /></TD>
                    <TD className="text-right font-medium">{formatRupiah(b.totalAmount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
