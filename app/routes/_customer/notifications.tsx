import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Bell, CheckCheck } from "lucide-react";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/shared/empty-state";
import { QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { requireUser } from "~/lib/auth.server";
import { zPage } from "~/lib/validation/common";
import { listNotifications } from "~/modules/notifications/notifications.server";
import { formatRelative } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";

export const meta: MetaFunction = () => [{ title: "Notifikasi — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const sp = new URL(request.url).searchParams;
  const r = await listNotifications(user.id, zPage.parse(sp.get("page") ?? 1));
  return json({ pagination: r.pagination, items: r.items.map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, read: !!n.readAt, createdAt: n.createdAt.toISOString() })) });
}

export default function CustomerNotifications() {
  const { items, pagination } = useLoaderData<typeof loader>();
  const unread = items.some((i) => !i.read);
  return (
    <>
      <PageHeader title="Notifikasi" description="Pembaruan booking, pembayaran, dan pengingat." actions={unread && <QuickAction intent="read-all" action="/api/resources/notifications" variant="outline"><CheckCheck /> Tandai semua dibaca</QuickAction>} />
      <Card>
        {items.length === 0 ? <EmptyState icon={Bell} title="Belum ada notifikasi" description="Kami akan memberi tahu Anda tentang status booking dan pembayaran." /> : (
          <ul className="divide-y divide-border">
            {items.map((n) => (
              <li key={n.id} className={cn("flex items-start gap-3 p-4", !n.read && "bg-primary/5")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-primary")} aria-hidden />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-medium">{n.title}</p>
                  <p className="text-sm text-muted-foreground">{n.body}</p>
                  <p className="text-xs text-muted-foreground">{formatRelative(n.createdAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {n.link && n.link.startsWith("/") && <Link to={n.link} className="text-xs font-medium text-primary hover:underline">Buka</Link>}
                  {!n.read && <QuickAction intent="read" fields={{ id: n.id }} action="/api/resources/notifications" variant="ghost">Tandai dibaca</QuickAction>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={pagination} />
      </Card>
    </>
  );
}
