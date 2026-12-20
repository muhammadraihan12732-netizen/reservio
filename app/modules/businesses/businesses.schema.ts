import { z } from "zod";
import { emptyToUndefined, zCheckbox, zEmail, zId, zOptionalText, zPositiveInt } from "~/lib/validation/common";

const optionalEmail = z.preprocess(emptyToUndefined, zEmail.optional());
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url("URL tidak valid").max(300).optional());
const optionalId = z.preprocess(emptyToUndefined, zId.optional());

export const createBusinessSchema = z.object({
  name: z.string().trim().min(3, "Minimal 3 karakter").max(80),
  categoryId: optionalId,
  description: zOptionalText(1000),
  phone: z.preprocess(emptyToUndefined, z.string().trim().max(20).optional()),
  email: optionalEmail,
  city: zOptionalText(80),
  address: zOptionalText(250),
  timezone: z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]).default("Asia/Jakarta"),
});

export const updateBusinessSchema = z.object({
  name: z.string().trim().min(3).max(80),
  categoryId: optionalId,
  description: zOptionalText(1000),
  phone: z.preprocess(emptyToUndefined, z.string().trim().max(20).optional()),
  email: optionalEmail,
  website: optionalUrl,
  timezone: z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]),
});

const hours = z.coerce.number().int().min(0).max(24 * 60);
const percent = z.coerce.number().int().min(0).max(100);

export const settingsSchema = z
  .object({
    slotIntervalMin: z.coerce.number().int().refine((v) => [5, 10, 15, 20, 30, 45, 60].includes(v), "Interval tidak valid"),
    minNoticeMin: z.coerce.number().int().min(0).max(14 * 24 * 60),
    maxAdvanceDays: z.coerce.number().int().min(1).max(365),
    bookingExpiryMin: z.coerce.number().int().min(5).max(24 * 60),
    autoConfirm: zCheckbox,
    cancellationWindowHours: hours,
    rescheduleWindowHours: hours,
    maxReschedules: z.coerce.number().int().min(0).max(10),
    tier1Hours: hours,
    tier1Percent: percent,
    tier2Hours: hours,
    tier2Percent: percent,
    tier3Percent: percent,
    reminderHoursBefore: z.coerce.number().int().min(1).max(168),
    checkinOpensMinBefore: z.coerce.number().int().min(0).max(24 * 60),
    policyText: zOptionalText(3000),
    notifyWhatsapp: zCheckbox,
    loyaltyEnabled: zCheckbox,
    loyaltyPointsPer10k: z.coerce.number().int().min(0).max(100),
  })
  .refine((v) => v.tier1Hours > v.tier2Hours, { path: ["tier1Hours"], message: "Jam tier 1 harus lebih besar dari tier 2" })
  .refine((v) => v.tier1Percent >= v.tier2Percent && v.tier2Percent >= v.tier3Percent, {
    path: ["tier1Percent"],
    message: "Persentase refund harus menurun (tier 1 ≥ tier 2 ≥ tier 3)",
  });

export const holidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.preprocess(emptyToUndefined, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  branchId: optionalId,
  reason: zOptionalText(120),
});

export const idSchema = z.object({ id: zId });
export const pageSchema = z.object({ page: zPositiveInt.catch(1) });
