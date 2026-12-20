import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useRevalidator } from "@remix-run/react";
import { Activity, AlertTriangle, CheckCircle2, Database, HardDrive, Plug, RefreshCw, Server } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { PageHeader } from "~/components/shared/page-header";
import { requireSuperAdmin } from "~/lib/auth.server";
import { getSystemHealth, listBackups } from "~/modules/admin/admin.server";
import { formatDateTime } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Kesehatan Sistem — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const [h, b] = await Promise.all([getSystemHealth(), listBackups()]);
  return json({
    checkedAt: h.checkedAt.toISOString(), db: h.db, app: h.app, integrations: h.integrations, queues: h.queues, elapsedMs: h.elapsedMs,
    backups: { dir: b.dir, files: b.files.map((f) => ({ ...f, modifiedAt: f.modifiedAt.toISOString() })) },
  });
}

function uptime(sec: number) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return [d && `${d}h`, h && `${h}j`, `${m}m`].filter(Boolean).join(" ");
}

const QUEUE_LABEL: Record<string, string> = {
  pendingRefunds: "Refund tertunda", stalePending: "Booking pending melewati batas (job expiry tertinggal?)",
  failedEmails: "Notifikasi gagal (24 jam)", failedPayments: "Pembayaran gagal (24 jam)", webhookEvents: "Event webhook (24 jam)",
};
const WARN_KEYS = new Set(["pendingRefunds", "stalePending", "failedEmails"]);

export default function AdminHealth() {
  const d = useLoaderData<typeof loader>();
  const rev = useRevalidator();
  return (
    <>
      <PageHeader title="Kesehatan Sistem" description={`Diperiksa ${formatDateTime(d.checkedAt)} · ${d.elapsedMs} ms`}
        actions={<Button variant="outline" onClick={() => rev.revalidate()} loading={rev.state === "loading"}><RefreshCw /> Periksa ulang</Button>} />
      <div className="mb-6 grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Database className="size-5 text-primary" /> Database</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Status">{d.db.ok ? <Badge tone="success"><CheckCircle2 className="size-3" /> Terhubung</Badge> : <Badge tone="danger"><AlertTriangle className="size-3" /> Tidak terhubung</Badge>}</Row>
            <Row label="Latensi">{d.db.latencyMs} ms</Row><Row label="Versi">{d.db.version || "—"}</Row><Row label="Ukuran">{d.db.size}</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Server className="size-5 text-primary" /> Aplikasi</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Lingkungan"><Badge tone={d.app.env === "production" ? "success" : "warning"}>{d.app.env}</Badge></Row>
            <Row label="Uptime">{uptime(d.app.uptimeSec)}</Row><Row label="Node">{d.app.node}</Row><Row label="Memori">{d.app.rssMb} MB RSS · {d.app.heapMb} MB heap</Row>
          </CardContent>
        </Card>
      </div>
      <Card className="mb-6">
        <CardHeader><CardTitle className="flex items-center gap-2"><Plug className="size-5 text-primary" /> Integrasi</CardTitle></CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
          <Row label="Pembayaran">{d.integrations.payment}</Row><Row label="Email">{d.integrations.email}</Row>
          <Row label="WhatsApp">{d.integrations.whatsapp}</Row><Row label="Penyimpanan">{d.integrations.storage}</Row>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="size-5 text-primary" /> Antrean & anomali</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {Object.entries(d.queues as Record<string, number>).map(([k, v]) => <Row key={k} label={QUEUE_LABEL[k] ?? k}><Badge tone={v > 0 && WARN_KEYS.has(k) ? "warning" : "muted"}>{v}</Badge></Row>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><HardDrive className="size-5 text-primary" /> Backup terbaru</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.backups.files.length === 0 ? <p className="text-muted-foreground">Tidak ada berkas backup di <code className="rounded bg-muted px-1">{d.backups.dir}</code>. Jadwalkan <code className="rounded bg-muted px-1">pg_dump</code> (lihat docs/DEPLOYMENT.md).</p>
              : d.backups.files.map((f) => <Row key={f.name} label={<span className="font-mono text-xs">{f.name}</span>}>{f.sizeMb} MB · {formatDateTime(f.modifiedAt)}</Row>)}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4"><span className="text-muted-foreground">{label}</span><span className="text-right font-medium">{children}</span></div>;
}
