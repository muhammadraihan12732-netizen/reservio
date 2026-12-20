import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { ScrollText } from "lucide-react";
import { Card } from "~/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "~/components/ui/table";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { requireSuperAdmin } from "~/lib/auth.server";
import { zId, zPage } from "~/lib/validation/common";
import { listAuditLogs } from "~/modules/admin/admin.server";
import { formatDateTime } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Audit Log — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const biz = zId.safeParse(sp.get("businessId"));
  const r = await listAuditLogs({ q: sp.get("q")?.trim().slice(0, 80) || undefined, entity: sp.get("entity") || undefined, businessId: biz.success ? biz.data : undefined, page: zPage.parse(sp.get("page") ?? 1) });
  return json({
    pagination: r.pagination, entities: r.entities,
    items: r.items.map((l) => ({ id: l.id, at: l.createdAt.toISOString(), action: l.action, entity: l.entity, entityId: l.entityId, actor: l.actor?.email ?? "sistem", business: l.business?.name ?? null, ip: l.ipAddress, metadata: l.metadata ? JSON.stringify(l.metadata) : null })),
  });
}

export default function AdminAuditLogs() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Audit Log" description="Jejak aksi sensitif: perubahan data, pembayaran, refund, dan akses admin." />
      <Card>
        <FilterBar placeholder="Cari aksi, email aktor, atau ID entitas…" filters={[{ name: "entity", label: "Semua entitas", options: d.entities.map((e) => ({ value: e, label: e })) }]} />
        {d.items.length === 0 ? <EmptyState icon={ScrollText} title="Belum ada catatan" /> : (
          <div className="overflow-x-auto"><Table>
            <THead><TR><TH>Waktu</TH><TH>Aktor</TH><TH>Aksi</TH><TH>Entitas</TH><TH>Bisnis</TH><TH>Detail</TH></TR></THead>
            <TBody>{d.items.map((l) => (
              <TR key={l.id}>
                <TD className="whitespace-nowrap">{formatDateTime(l.at)}</TD>
                <TD>{l.actor}{l.ip && <p className="text-xs text-muted-foreground">{l.ip}</p>}</TD>
                <TD className="font-mono text-xs">{l.action}</TD>
                <TD>{l.entity}{l.entityId && <p className="max-w-[140px] truncate font-mono text-xs text-muted-foreground" title={l.entityId}>{l.entityId}</p>}</TD>
                <TD>{l.business ?? "—"}</TD>
                <TD className="max-w-[260px]">{l.metadata ? <code className="block truncate text-xs text-muted-foreground" title={l.metadata}>{l.metadata}</code> : "—"}</TD>
              </TR>))}</TBody>
          </Table></div>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
