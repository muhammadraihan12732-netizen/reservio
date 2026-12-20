import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Download, Plus, Users } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { Field } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { emptyToUndefined, success, zEmail, zName, zOptionalPhone, zPage } from "~/lib/validation/common";
import { allTags, createWalkInCustomer, listCustomers, segmentOf } from "~/modules/customers/customers.server";
import { SEGMENT_LABEL } from "~/lib/constants/customers";
import { formatRupiah, formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Pelanggan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "customer:read");
  const sp = new URL(request.url).searchParams;
  const [r, tags] = await Promise.all([
    listCustomers(ctx.businessId, { q: sp.get("q")?.trim().slice(0, 80) || undefined, tag: sp.get("tag") || undefined, segment: sp.get("segment") || undefined, page: zPage.parse(sp.get("page") ?? 1) }),
    allTags(ctx.businessId),
  ]);
  return json({
    timezone: ctx.timezone, tags, pagination: r.pagination, canManage: ctx.can("customer:manage"), canExport: ctx.can("report:export"),
    items: r.items.map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, tags: c.tags, segment: segmentOf(c), bookings: c.totalBookings, spent: c.totalSpent, last: c.lastBookingAt?.toISOString() ?? null })),
  });
}

const schema = z.object({ intent: z.literal("create"), name: zName, email: z.preprocess(emptyToUndefined, zEmail.optional()), phone: zOptionalPhone });

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "customer:manage");
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  return safeAction(async () => { await createWalkInCustomer(ctx.businessId, ctx.user.id, p.data); return success("Pelanggan ditambahkan."); });
}

const TONE = { new: "info", regular: "muted", vip: "default", inactive: "warning", blacklisted: "danger" } as const;

export default function Customers() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Pelanggan" description="Riwayat, segmentasi, dan catatan pelanggan Anda."
        actions={<>
          {d.canExport && <a href="/api/resources/export?type=customers&format=xlsx" className={buttonVariants({ variant: "outline" })}><Download /> Ekspor</a>}
          {d.canManage && <FormDialog trigger={<Button><Plus /> Tambah pelanggan</Button>} title="Pelanggan baru" intent="create" submitLabel="Simpan">
            <Field label="Nama" name="name" required><Input required /></Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Email" name="email"><Input type="email" /></Field><Field label="Telepon" name="phone"><Input type="tel" /></Field></div>
          </FormDialog>}
        </>} />
      <Card>
        <FilterBar placeholder="Cari nama, email, telepon…" filters={[
          { name: "segment", label: "Semua segmen", options: Object.entries(SEGMENT_LABEL).map(([value, label]) => ({ value, label })) },
          ...(d.tags.length ? [{ name: "tag", label: "Semua tag", options: d.tags.map((t) => ({ value: t, label: t })) }] : []),
        ]} />
        {d.items.length === 0 ? <EmptyState icon={Users} title="Belum ada pelanggan" description="Pelanggan muncul otomatis saat ada booking pertama." /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>Pelanggan</TH><TH>Segmen</TH><TH className="text-right">Booking</TH><TH className="text-right">Total belanja</TH><TH>Terakhir</TH></TR></THead>
            <TBody>{d.items.map((c) => (
              <TR key={c.id}>
                <TD><Link to={c.id} className="font-medium text-primary hover:underline">{c.name}</Link><p className="text-xs text-muted-foreground">{c.email ?? c.phone ?? "—"}</p>{c.tags.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{c.tags.map((t) => <Badge key={t} tone="muted">{t}</Badge>)}</div>}</TD>
                <TD><Badge tone={TONE[c.segment]}>{SEGMENT_LABEL[c.segment]}</Badge></TD>
                <TD className="text-right">{c.bookings}</TD>
                <TD className="text-right font-medium">{formatRupiah(c.spent)}</TD>
                <TD className="whitespace-nowrap">{c.last ? formatShortDate(c.last, d.timezone) : "—"}</TD>
              </TR>))}</TBody>
          </Table></div>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
