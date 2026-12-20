import { db, isUniqueViolation, transaction, type Db, Prisma } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { paginate, pageMeta } from "~/lib/utils/pagination";

export class ReviewError extends Error {}

async function recalcRating(tx: Db, businessId: string) {
  const agg = await tx.review.aggregate({ where: { businessId, status: "PUBLISHED" }, _avg: { rating: true }, _count: true });
  await tx.business.update({ where: { id: businessId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count } });
}

export async function createReview(userId: string, bookingId: string, rating: number, comment?: string) {
  const booking = await db.booking.findFirst({ where: { id: bookingId, userId }, select: { id: true, businessId: true, status: true } });
  if (!booking) throw new ReviewError("Booking tidak ditemukan.");
  if (booking.status !== "COMPLETED") throw new ReviewError("Ulasan hanya dapat diberikan setelah layanan selesai.");
  try {
    await transaction(async (tx) => {
      await tx.review.create({ data: { bookingId, businessId: booking.businessId, userId, rating, comment: comment ?? null, status: "PUBLISHED" } });
      await recalcRating(tx, booking.businessId);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ReviewError("Anda sudah memberi ulasan untuk booking ini.");
    throw e;
  }
}

export async function updateReview(userId: string, reviewId: string, rating: number, comment?: string) {
  await transaction(async (tx) => {
    const r = await tx.review.findFirst({ where: { id: reviewId, userId } });
    if (!r) throw new ReviewError("Ulasan tidak ditemukan.");
    await tx.review.update({ where: { id: r.id }, data: { rating, comment: comment ?? null } });
    await recalcRating(tx, r.businessId);
  });
}

export async function deleteReview(userId: string, reviewId: string) {
  await transaction(async (tx) => {
    const r = await tx.review.findFirst({ where: { id: reviewId, userId } });
    if (!r) throw new ReviewError("Ulasan tidak ditemukan.");
    await tx.review.delete({ where: { id: r.id } });
    await recalcRating(tx, r.businessId);
  });
}

export async function customerReviewState(userId: string) {
  const [reviews, reviewable] = await Promise.all([
    db.review.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { business: { select: { name: true, slug: true } }, booking: { select: { reference: true, items: { select: { name: true } } } } } }),
    db.booking.findMany({
      where: { userId, status: "COMPLETED", review: null },
      orderBy: { completedAt: "desc" },
      take: 20,
      include: { business: { select: { name: true } }, items: { select: { name: true } } },
    }),
  ]);
  return { reviews, reviewable };
}

// ───────── Bisnis ─────────

export async function listBusinessReviews(businessId: string, opts: { status?: string; page?: number }) {
  const { skip, take, page, pageSize } = paginate(opts.page ?? 1, 15);
  const where: Prisma.ReviewWhereInput = { businessId, ...(opts.status === "PUBLISHED" || opts.status === "HIDDEN" || opts.status === "PENDING" ? { status: opts.status } : {}) };
  const [items, total, agg] = await Promise.all([
    db.review.findMany({
      where, orderBy: { createdAt: "desc" }, skip, take,
      include: { user: { select: { profile: { select: { fullName: true } } } }, booking: { select: { reference: true, items: { select: { name: true } } } } },
    }),
    db.review.count({ where }),
    db.review.groupBy({ by: ["rating"], where: { businessId, status: "PUBLISHED" }, _count: true }),
  ]);
  const distribution = [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: agg.find((a) => a.rating === r)?._count ?? 0 }));
  return { items, pagination: pageMeta(page, pageSize, total), distribution };
}

export async function respondToReview(businessId: string, actorId: string, reviewId: string, response: string) {
  const res = await db.review.updateMany({ where: { id: reviewId, businessId }, data: { response, respondedAt: new Date() } });
  if (res.count === 0) throw new ReviewError("Ulasan tidak ditemukan.");
  await audit({ actorId, businessId, action: "review.respond", entity: "review", entityId: reviewId });
}

export async function reportReview(businessId: string, actorId: string, reviewId: string, reason: string) {
  const res = await db.review.updateMany({ where: { id: reviewId, businessId }, data: { reportedAt: new Date(), reportReason: reason } });
  if (res.count === 0) throw new ReviewError("Ulasan tidak ditemukan.");
  await audit({ actorId, businessId, action: "review.report", entity: "review", entityId: reviewId, metadata: { reason } });
}

/** Moderasi oleh bisnis: sembunyikan/tampilkan. Ulasan yang sudah dilaporkan & disembunyikan admin tidak bisa dibuka lagi oleh bisnis. */
export async function setReviewVisibility(businessId: string, actorId: string, reviewId: string, status: "PUBLISHED" | "HIDDEN") {
  await transaction(async (tx) => {
    const r = await tx.review.findFirst({ where: { id: reviewId, businessId } });
    if (!r) throw new ReviewError("Ulasan tidak ditemukan.");
    if (status === "PUBLISHED" && r.reportedAt && r.status === "HIDDEN") throw new ReviewError("Ulasan ini dilaporkan dan hanya dapat ditampilkan kembali oleh admin platform.");
    await tx.review.update({ where: { id: r.id }, data: { status } });
    await recalcRating(tx, businessId);
  });
  await audit({ actorId, businessId, action: "review.visibility", entity: "review", entityId: reviewId, metadata: { status } });
}

// ───────── Admin ─────────

export async function listReportedReviews(page = 1) {
  const { skip, take, page: p, pageSize } = paginate(page, 20);
  const where: Prisma.ReviewWhereInput = { reportedAt: { not: null } };
  const [items, total] = await Promise.all([
    db.review.findMany({
      where, orderBy: { reportedAt: "desc" }, skip, take,
      include: { business: { select: { name: true } }, user: { select: { email: true, profile: { select: { fullName: true } } } } },
    }),
    db.review.count({ where }),
  ]);
  return { items, pagination: pageMeta(p, pageSize, total) };
}

export async function adminModerateReview(actorId: string, reviewId: string, action: "hide" | "publish" | "dismiss") {
  await transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id: reviewId } });
    if (!r) throw new ReviewError("Ulasan tidak ditemukan.");
    await tx.review.update({
      where: { id: r.id },
      data: action === "hide" ? { status: "HIDDEN" } : action === "publish" ? { status: "PUBLISHED", reportedAt: null, reportReason: null } : { reportedAt: null, reportReason: null },
    });
    await recalcRating(tx, r.businessId);
  });
  await audit({ actorId, action: `review.admin_${action}`, entity: "review", entityId: reviewId });
}
