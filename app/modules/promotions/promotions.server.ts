import { z } from "zod";
import { db, isUniqueViolation } from "~/lib/db.server";
import { audit } from "~/lib/audit.server";
import { emptyToUndefined, zCheckbox, zId, zOptionalText, zRupiah } from "~/lib/validation/common";

export class PromotionError extends Error {}

const optionalInt = z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).optional());
const optionalDate = z.preprocess(emptyToUndefined, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional());

export const couponSchema = z
  .object({
    id: z.preprocess(emptyToUndefined, zId.optional()),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,20}$/, "Kode 3–20 karakter: huruf besar, angka, - atau _"),
    description: zOptionalText(200),
    type: z.enum(["PERCENT", "FIXED"]),
    value: z.coerce.number().int().min(1, "Nilai harus lebih dari 0"),
    maxDiscount: z.preprocess(emptyToUndefined, zRupiah.optional()),
    minAmount: z.preprocess(emptyToUndefined, zRupiah.default(0)),
    maxRedemptions: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).optional()),
    perUserLimit: z.coerce.number().int().min(1).max(100).default(1),
    validFrom: optionalDate,
    validUntil: optionalDate,
    isActive: zCheckbox,
  })
  .superRefine((v, ctx) => {
    if (v.type === "PERCENT" && v.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "Persentase maksimal 100" });
    if (v.validFrom && v.validUntil && v.validUntil < v.validFrom) ctx.addIssue({ code: "custom", path: ["validUntil"], message: "Tanggal akhir sebelum tanggal mulai" });
  });
void optionalInt;

export type CouponInput = z.infer<typeof couponSchema>;

export function listCoupons(businessId: string) {
  return db.coupon.findMany({ where: { businessId }, orderBy: { createdAt: "desc" } });
}

export async function saveCoupon(businessId: string, actorId: string, v: CouponInput, timezone: string) {
  const from = v.validFrom ? new Date(`${v.validFrom}T00:00:00${tzOffset(timezone)}`) : null;
  const until = v.validUntil ? new Date(`${v.validUntil}T23:59:59${tzOffset(timezone)}`) : null;
  const data = {
    code: v.code, description: v.description ?? null, type: v.type, value: v.value, maxDiscount: v.type === "PERCENT" ? v.maxDiscount ?? null : null,
    minAmount: v.minAmount, maxRedemptions: v.maxRedemptions ?? null, perUserLimit: v.perUserLimit, validFrom: from, validUntil: until, isActive: v.isActive,
  };
  try {
    if (v.id) {
      const res = await db.coupon.updateMany({ where: { id: v.id, businessId }, data });
      if (res.count === 0) throw new PromotionError("Kupon tidak ditemukan.");
    } else {
      await db.coupon.create({ data: { ...data, businessId } });
    }
  } catch (e) {
    if (isUniqueViolation(e)) throw new PromotionError("Kode kupon sudah dipakai.");
    throw e;
  }
  await audit({ actorId, businessId, action: v.id ? "coupon.update" : "coupon.create", entity: "coupon", entityId: v.id });
}

function tzOffset(tz: string) {
  return tz === "Asia/Jayapura" ? "+09:00" : tz === "Asia/Makassar" ? "+08:00" : "+07:00";
}

export async function toggleCoupon(businessId: string, id: string, isActive: boolean) {
  const res = await db.coupon.updateMany({ where: { id, businessId }, data: { isActive } });
  if (res.count === 0) throw new PromotionError("Kupon tidak ditemukan.");
}

export async function deleteCoupon(businessId: string, actorId: string, id: string) {
  const used = await db.couponRedemption.count({ where: { couponId: id, coupon: { businessId } } });
  if (used > 0) throw new PromotionError("Kupon sudah pernah dipakai. Nonaktifkan saja.");
  const res = await db.coupon.deleteMany({ where: { id, businessId } });
  if (res.count === 0) throw new PromotionError("Kupon tidak ditemukan.");
  await audit({ actorId, businessId, action: "coupon.delete", entity: "coupon", entityId: id });
}
