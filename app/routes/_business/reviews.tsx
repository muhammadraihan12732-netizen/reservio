import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Eye, EyeOff, Flag, MessageSquareReply, Star } from "lucide-react";
import { z } from "zod";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Textarea } from "~/components/ui/input";
import { Progress } from "~/components/ui/progress";
import { EmptyState } from "~/components/shared/empty-state";
import { FilterBar } from "~/components/shared/filter-bar";
import { Field, QuickAction } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { Pagination } from "~/components/shared/pagination";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zPage } from "~/lib/validation/common";
import { listBusinessReviews, reportReview, respondToReview, setReviewVisibility } from "~/modules/reviews/reviews.server";
import { formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Ulasan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "review:manage");
  const sp = new URL(request.url).searchParams;
  const r = await listBusinessReviews(ctx.businessId, { status: sp.get("status") || undefined, page: zPage.parse(sp.get("page") ?? 1) });
  const total = r.distribution.reduce((a, x) => a + x.count, 0);
  const avg = total ? r.distribution.reduce((a, x) => a + x.rating * x.count, 0) / total : 0;
  return json({
    timezone: ctx.timezone, pagination: r.pagination, distribution: r.distribution, total, avg,
    items: r.items.map((x) => ({ id: x.id, rating: x.rating, comment: x.comment, response: x.response, status: x.status, reported: !!x.reportedAt, createdAt: x.createdAt.toISOString(), name: x.user.profile?.fullName ?? "Pelanggan", service: x.booking.items.map((i) => i.name).join(", "), reference: x.booking.reference })),
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("respond"), reviewId: zId, response: z.string().trim().min(2, "Balasan terlalu pendek").max(1000) }),
  z.object({ intent: z.literal("report"), reviewId: zId, reason: z.string().trim().min(5, "Jelaskan alasannya").max(300) }),
  z.object({ intent: z.literal("hide"), reviewId: zId }),
  z.object({ intent: z.literal("show"), reviewId: zId }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "review:manage");
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  const d = p.data;
  return safeAction(async () => {
    switch (d.intent) {
      case "respond": await respondToReview(ctx.businessId, ctx.user.id, d.reviewId, d.response); return success("Balasan terkirim.");
      case "report": await reportReview(ctx.businessId, ctx.user.id, d.reviewId, d.reason); return success("Ulasan dilaporkan ke admin platform.");
      case "hide": await setReviewVisibility(ctx.businessId, ctx.user.id, d.reviewId, "HIDDEN"); return success("Ulasan disembunyikan.");
      case "show": await setReviewVisibility(ctx.businessId, ctx.user.id, d.reviewId, "PUBLISHED"); return success("Ulasan ditampilkan.");
    }
  });
}

export default function Reviews() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Ulasan Pelanggan" description="Tanggapi ulasan dan jaga reputasi bisnis Anda." />
      <div className="mb-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="space-y-4 p-5">
          <div className="flex items-end gap-3"><span className="text-5xl font-extrabold">{d.total ? d.avg.toFixed(1) : "—"}</span><span className="pb-1.5 text-sm text-muted-foreground">dari 5 · {d.total} ulasan</span></div>
          <div className="space-y-2">{d.distribution.map((x) => <div key={x.rating} className="flex items-center gap-2 text-xs"><span className="flex w-6 items-center gap-0.5">{x.rating}<Star className="size-3 fill-warning text-warning" /></span><Progress value={d.total ? (x.count / d.total) * 100 : 0} className="flex-1" /><span className="w-6 text-right text-muted-foreground">{x.count}</span></div>)}</div>
        </Card>
        <Card>
          <FilterBar placeholder="Cari ulasan…" filters={[{ name: "status", label: "Semua status", options: [{ value: "PUBLISHED", label: "Tampil" }, { value: "HIDDEN", label: "Disembunyikan" }] }]} />
          {d.items.length === 0 ? <EmptyState icon={Star} title="Belum ada ulasan" description="Ulasan muncul setelah pelanggan menyelesaikan layanan." /> : (
            <ul className="divide-y divide-border">{d.items.map((r) => (
              <li key={r.id} className="space-y-3 p-5">
                <div className="flex items-start gap-3"><Avatar name={r.name} className="size-10" />
                  <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{r.name}</p><StatusBadge kind="review" value={r.status} />{r.reported && <Badge tone="warning">Dilaporkan</Badge>}</div>
                    <p className="text-xs text-muted-foreground">{r.service} · {r.reference} · {formatShortDate(r.createdAt, d.timezone)}</p></div>
                  <span className="flex" aria-label={`${r.rating} dari 5`}>{Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`size-4 ${i < r.rating ? "fill-warning text-warning" : "text-muted-foreground/40"}`} />)}</span></div>
                {r.comment && <p className="text-sm">{r.comment}</p>}
                {r.response && <p className="rounded-lg bg-primary/10 p-3 text-sm"><strong className="text-primary">Balasan Anda:</strong> {r.response}</p>}
                <div className="flex flex-wrap gap-2">
                  <FormDialog trigger={<Button size="sm" variant="outline"><MessageSquareReply /> {r.response ? "Ubah balasan" : "Balas"}</Button>} title="Balas ulasan" intent="respond" fields={{ reviewId: r.id }} submitLabel="Kirim balasan"><Field label="Balasan" name="response"><Textarea rows={4} maxLength={1000} defaultValue={r.response ?? ""} required /></Field></FormDialog>
                  {r.status === "PUBLISHED" ? <QuickAction intent="hide" fields={{ reviewId: r.id }} variant="ghost" confirm="Sembunyikan ulasan ini dari halaman publik?"><EyeOff /> Sembunyikan</QuickAction> : <QuickAction intent="show" fields={{ reviewId: r.id }} variant="ghost"><Eye /> Tampilkan</QuickAction>}
                  {!r.reported && <FormDialog trigger={<Button size="sm" variant="ghost" className="text-destructive"><Flag /> Laporkan</Button>} title="Laporkan ulasan" description="Admin platform akan meninjau ulasan yang melanggar ketentuan." intent="report" fields={{ reviewId: r.id }} submitLabel="Laporkan" destructive><Field label="Alasan" name="reason"><Textarea rows={3} maxLength={300} required /></Field></FormDialog>}
                </div>
              </li>))}</ul>
          )}
          <Pagination pagination={d.pagination} />
        </Card>
      </div>
    </>
  );
}
