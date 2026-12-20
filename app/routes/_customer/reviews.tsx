import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Pencil, Star, Trash2 } from "lucide-react";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Select, Textarea } from "~/components/ui/input";
import { ConfirmDialog, FormDialog } from "~/components/shared/form-dialog";
import { EmptyState } from "~/components/shared/empty-state";
import { Field } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireUser } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId, zOptionalText } from "~/lib/validation/common";
import { createReview, customerReviewState, deleteReview, updateReview } from "~/modules/reviews/reviews.server";
import { formatShortDate } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Ulasan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const s = await customerReviewState(user.id);
  return json({
    timezone: user.timezone,
    reviews: s.reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, status: r.status, response: r.response, createdAt: r.createdAt.toISOString(), business: r.business, service: r.booking.items.map((i) => i.name).join(", ") })),
    reviewable: s.reviewable.map((b) => ({ id: b.id, business: b.business.name, service: b.items.map((i) => i.name).join(", "), completedAt: (b.completedAt ?? b.endsAt).toISOString() })),
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("create"), bookingId: zId, rating: z.coerce.number().int().min(1).max(5), comment: zOptionalText(1000) }),
  z.object({ intent: z.literal("update"), reviewId: zId, rating: z.coerce.number().int().min(1).max(5), comment: zOptionalText(1000) }),
  z.object({ intent: z.literal("delete"), reviewId: zId }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const parsed = await parseForm(request, schema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const d = parsed.data;
  return safeAction(async () => {
    if (d.intent === "create") { await createReview(user.id, d.bookingId, d.rating, d.comment); return success("Ulasan terkirim."); }
    if (d.intent === "update") { await updateReview(user.id, d.reviewId, d.rating, d.comment); return success("Ulasan diperbarui."); }
    await deleteReview(user.id, d.reviewId);
    return success("Ulasan dihapus.");
  });
}

const Stars = ({ n }: { n: number }) => <span className="flex" aria-label={`${n} dari 5`}>{Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`size-4 ${i < n ? "fill-warning text-warning" : "text-muted-foreground/40"}`} />)}</span>;
const RatingFields = ({ rating = 5, comment = "" }: { rating?: number; comment?: string }) => (
  <>
    <Field label="Rating" name="rating"><Select defaultValue={String(rating)}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)} ({n})</option>)}</Select></Field>
    <Field label="Komentar" name="comment"><Textarea rows={4} maxLength={1000} defaultValue={comment} placeholder="Ceritakan pengalaman Anda…" /></Field>
  </>
);

export default function CustomerReviews() {
  const { reviews, reviewable, timezone } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Ulasan" description="Bagikan pengalaman Anda untuk membantu pelanggan lain." />
      {reviewable.length > 0 && (
        <Card className="mb-6">
          <CardHeader><CardTitle>Menunggu ulasan Anda</CardTitle></CardHeader>
          <CardContent className="divide-y divide-border">
            {reviewable.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div><p className="font-medium">{b.service}</p><p className="text-sm text-muted-foreground">{b.business} · {formatShortDate(b.completedAt, timezone)}</p></div>
                <FormDialog trigger={<Button size="sm"><Star /> Beri ulasan</Button>} title={`Ulasan untuk ${b.business}`} intent="create" fields={{ bookingId: b.id }} submitLabel="Kirim ulasan"><RatingFields /></FormDialog>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Ulasan saya</CardTitle></CardHeader>
        <CardContent>
          {reviews.length === 0 ? <EmptyState icon={Star} title="Belum ada ulasan" description="Ulasan dapat diberikan setelah layanan selesai." /> : (
            <ul className="divide-y divide-border">
              {reviews.map((r) => (
                <li key={r.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><div><Link to={`/booking/${r.business.slug}`} className="font-semibold hover:text-primary">{r.business.name}</Link><p className="text-xs text-muted-foreground">{r.service} · {formatShortDate(r.createdAt, timezone)}</p></div>
                    <div className="flex items-center gap-2"><StatusBadge kind="review" value={r.status} /><Stars n={r.rating} /></div></div>
                  {r.comment && <p className="text-sm">{r.comment}</p>}
                  {r.response && <p className="rounded-lg bg-primary/10 p-3 text-sm"><strong className="text-primary">Balasan bisnis:</strong> {r.response}</p>}
                  <div className="flex gap-2">
                    <FormDialog trigger={<Button size="sm" variant="outline"><Pencil /> Ubah</Button>} title="Ubah ulasan" intent="update" fields={{ reviewId: r.id }}><RatingFields rating={r.rating} comment={r.comment ?? ""} /></FormDialog>
                    <ConfirmDialog trigger={<Button size="sm" variant="ghost" className="text-destructive"><Trash2 /> Hapus</Button>} title="Hapus ulasan?" description="Ulasan akan dihapus permanen dan rating bisnis dihitung ulang." intent="delete" fields={{ reviewId: r.id }} confirmLabel="Hapus" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
