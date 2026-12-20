import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { CheckCircle2, EyeOff, MessageSquareWarning, ShieldCheck, Star } from "lucide-react";
import { z } from "zod";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/shared/empty-state";
import { QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireSuperAdmin } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zPage } from "~/lib/validation/common";
import { adminModerateReview, listReportedReviews } from "~/modules/reviews/reviews.server";
import { formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Moderasi Ulasan — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const sp = new URL(request.url).searchParams;
  const r = await listReportedReviews(zPage.parse(sp.get("page") ?? 1));
  return json({
    pagination: r.pagination,
    items: r.items.map((x) => ({ id: x.id, rating: x.rating, comment: x.comment, status: x.status, reason: x.reportReason, reportedAt: x.reportedAt?.toISOString() ?? null, business: x.business.name, author: x.user.profile?.fullName ?? x.user.email })),
  });
}

const schema = z.object({ intent: z.enum(["hide", "publish", "dismiss"]), reviewId: zId });

export async function action({ request }: ActionFunctionArgs) {
  const admin = await requireSuperAdmin(request);
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  return safeAction(async () => {
    await adminModerateReview(admin.id, p.data.reviewId, p.data.intent);
    return success(p.data.intent === "hide" ? "Ulasan disembunyikan." : p.data.intent === "publish" ? "Ulasan dipulihkan dan laporan dihapus." : "Laporan diabaikan.");
  });
}

export default function AdminReviews() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Moderasi Ulasan" description="Ulasan yang dilaporkan oleh pemilik bisnis." />
      <Card>
        {d.items.length === 0 ? <EmptyState icon={ShieldCheck} title="Tidak ada laporan" description="Semua ulasan bersih. Laporan dari bisnis akan muncul di sini." /> : (
          <ul className="divide-y divide-border">
            {d.items.map((r) => (
              <li key={r.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{r.author}</p><span className="text-sm text-muted-foreground">→ {r.business}</span>
                  <StatusBadge kind="review" value={r.status} />
                  <span className="ml-auto flex" aria-label={`${r.rating} dari 5`}>{Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`size-4 ${i < r.rating ? "fill-warning text-warning" : "text-muted-foreground/40"}`} />)}</span>
                </div>
                <p className="text-sm">{r.comment ?? <em className="text-muted-foreground">Tanpa komentar</em>}</p>
                <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm"><MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-warning" /><span><Badge tone="warning">Dilaporkan {r.reportedAt ? formatShortDate(r.reportedAt) : ""}</Badge> {r.reason}</span></p>
                <div className="flex flex-wrap gap-2">
                  {r.status === "PUBLISHED" && <QuickAction intent="hide" fields={{ reviewId: r.id }} variant="destructive" confirm="Sembunyikan ulasan ini dari halaman publik?"><EyeOff /> Sembunyikan</QuickAction>}
                  <QuickAction intent="publish" fields={{ reviewId: r.id }} variant="outline"><CheckCircle2 /> Pulihkan & hapus laporan</QuickAction>
                  <QuickAction intent="dismiss" fields={{ reviewId: r.id }} variant="ghost">Abaikan laporan</QuickAction>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={d.pagination} />
      </Card>
    </>
  );
}
