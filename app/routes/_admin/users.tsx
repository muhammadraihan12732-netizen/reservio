import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Ban, CheckCircle2, Users } from "lucide-react";
import { z } from "zod";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { requireSuperAdmin } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zPage } from "~/lib/validation/common";
import { listUsers, setUserStatus } from "~/modules/users/users.server";
import { formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Pengguna — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const admin = await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const r = await listUsers({ q: sp.get("q")?.trim().slice(0, 60) || undefined, status: sp.get("status") || undefined, page: zPage.parse(sp.get("page") ?? 1) });
  return json({
    me: admin.id, pagination: r.pagination,
    items: r.items.map((u) => ({ id: u.id, email: u.email, name: u.profile?.fullName ?? u.email, avatarUrl: u.profile?.avatarUrl ?? null, role: u.globalRole.key, status: u.status, verified: !!u.emailVerifiedAt, twoFactor: !!u.totpEnabledAt, createdAt: u.createdAt.toISOString(), memberships: u._count.memberships, bookings: u._count.bookings })),
  });
}

const schema = z.object({ intent: z.enum(["suspend", "activate"]), id: zId });

export async function action({ request }: ActionFunctionArgs) {
  const admin = await requireSuperAdmin(request);
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  return safeAction(async () => {
    await setUserStatus(admin.id, p.data.id, p.data.intent === "suspend" ? "SUSPENDED" : "ACTIVE");
    return success(p.data.intent === "suspend" ? "Akun ditangguhkan dan semua sesi dihentikan." : "Akun diaktifkan.");
  });
}

const ROLE_LABEL: Record<string, string> = { SUPER_ADMIN: "Super Admin", CUSTOMER: "Pelanggan", BUSINESS_OWNER: "Pemilik bisnis", STAFF: "Staf" };

export default function AdminUsers() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Pengguna" description="Semua akun di platform." />
      <Card>
        <FilterBar placeholder="Cari nama atau email…" filters={[{ name: "status", label: "Semua status", options: [{ value: "ACTIVE", label: "Aktif" }, { value: "SUSPENDED", label: "Ditangguhkan" }] }]} />
        {d.items.length === 0 ? <EmptyState icon={Users} title="Tidak ada pengguna" /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>Pengguna</TH><TH>Peran</TH><TH>Keamanan</TH><TH className="text-right">Booking</TH><TH>Bergabung</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>{d.items.map((u) => (
              <TR key={u.id}>
                <TD><div className="flex items-center gap-3"><Avatar name={u.name} src={u.avatarUrl} className="size-9" /><div><p className="font-medium">{u.name}</p><p className="text-xs text-muted-foreground">{u.email}</p></div></div></TD>
                <TD>{ROLE_LABEL[u.role] ?? u.role}{u.memberships > 0 && <p className="text-xs text-muted-foreground">{u.memberships} bisnis</p>}</TD>
                <TD className="space-x-1">{u.verified ? <Badge tone="success">Email terverifikasi</Badge> : <Badge tone="warning">Belum verifikasi</Badge>}{u.twoFactor && <Badge tone="info">2FA</Badge>}</TD>
                <TD className="text-right">{u.bookings}</TD><TD className="whitespace-nowrap">{formatShortDate(u.createdAt)}</TD>
                <TD>{u.status === "ACTIVE" ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Ditangguhkan</Badge>}</TD>
                <TD className="text-right">{u.id !== d.me && u.role !== "SUPER_ADMIN" && (u.status === "SUSPENDED"
                  ? <QuickAction intent="activate" fields={{ id: u.id }} variant="success"><CheckCircle2 /> Aktifkan</QuickAction>
                  : <QuickAction intent="suspend" fields={{ id: u.id }} variant="ghost" confirm={`Tangguhkan ${u.email}? Semua sesi akan dihentikan.`}><Ban /> Tangguhkan</QuickAction>)}</TD>
              </TR>))}</TBody>
          </Table></div>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
