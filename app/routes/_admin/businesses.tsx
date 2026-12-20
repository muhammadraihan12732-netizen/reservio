import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Ban, CheckCircle2, Store } from "lucide-react";
import { z } from "zod";
import { Card } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireSuperAdmin } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zPage } from "~/lib/validation/common";
import { listAllBusinesses, setBusinessStatus } from "~/modules/businesses/businesses.server";
import { formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Bisnis — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const r = await listAllBusinesses({ q: sp.get("q")?.trim().slice(0, 60) || undefined, status: sp.get("status") || undefined, page: zPage.parse(sp.get("page") ?? 1) });
  return json({
    pagination: r.pagination,
    items: r.items.map((b) => ({ id: b.id, name: b.name, slug: b.slug, status: b.status, city: b.branches[0]?.city ?? null, createdAt: b.createdAt.toISOString(), owner: b.owner.profile?.fullName ?? b.owner.email, ownerEmail: b.owner.email, plan: b.subscriptions[0]?.plan.name ?? "—", bookings: b._count.bookings, branches: b._count.branches })),
  });
}

const schema = z.object({ intent: z.enum(["suspend", "activate"]), id: zId });

export async function action({ request }: ActionFunctionArgs) {
  const admin = await requireSuperAdmin(request);
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  return safeAction(async () => {
    await setBusinessStatus(admin.id, p.data.id, p.data.intent === "suspend" ? "SUSPENDED" : "ACTIVE");
    return success(p.data.intent === "suspend" ? "Bisnis ditangguhkan." : "Bisnis diaktifkan.");
  });
}

export default function AdminBusinesses() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Bisnis" description="Seluruh tenant di platform." />
      <Card>
        <FilterBar placeholder="Cari nama atau slug…" filters={[{ name: "status", label: "Semua status", options: [{ value: "ACTIVE", label: "Aktif" }, { value: "PENDING", label: "Menunggu" }, { value: "SUSPENDED", label: "Ditangguhkan" }] }]} />
        {d.items.length === 0 ? <EmptyState icon={Store} title="Tidak ada bisnis" /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>Bisnis</TH><TH>Pemilik</TH><TH>Paket</TH><TH className="text-right">Booking</TH><TH>Terdaftar</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>{d.items.map((b) => (
              <TR key={b.id}>
                <TD><a href={`/booking/${b.slug}`} target="_blank" rel="noreferrer" className="font-medium hover:text-primary">{b.name}</a><p className="text-xs text-muted-foreground">/{b.slug}{b.city ? ` · ${b.city}` : ""}</p></TD>
                <TD>{b.owner}<p className="text-xs text-muted-foreground">{b.ownerEmail}</p></TD>
                <TD>{b.plan}</TD><TD className="text-right">{b.bookings}</TD><TD className="whitespace-nowrap">{formatShortDate(b.createdAt)}</TD>
                <TD><StatusBadge kind="business" value={b.status} /></TD>
                <TD className="text-right">{b.status === "SUSPENDED" || b.status === "PENDING"
                  ? <QuickAction intent="activate" fields={{ id: b.id }} variant="success"><CheckCircle2 /> Aktifkan</QuickAction>
                  : <QuickAction intent="suspend" fields={{ id: b.id }} variant="ghost" confirm={`Tangguhkan ${b.name}? Halaman publik dan booking baru akan dinonaktifkan.`}><Ban /> Tangguhkan</QuickAction>}</TD>
              </TR>))}</TBody>
          </Table></div>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
