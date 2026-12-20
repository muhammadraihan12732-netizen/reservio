import { z } from "zod";
import { emptyToUndefined, zCheckbox, zId, zOptionalText, zRupiah, zUuidArray } from "~/lib/validation/common";

const optionalId = z.preprocess(emptyToUndefined, zId.optional());
const optionalRupiah = z.preprocess(emptyToUndefined, zRupiah.optional());

export const serviceSchema = z
  .object({
    id: optionalId,
    name: z.string().trim().min(2, "Minimal 2 karakter").max(100),
    description: zOptionalText(1500),
    categoryId: optionalId,
    price: zRupiah,
    discountPrice: optionalRupiah,
    durationMin: z.coerce.number().int().min(5, "Minimal 5 menit").max(24 * 60),
    bufferMin: z.coerce.number().int().min(0).max(240).default(0),
    capacity: z.coerce.number().int().min(1).max(500).default(1),
    maxPartySize: z.coerce.number().int().min(1).max(100).default(1),
    requiresStaff: zCheckbox,
    resourceType: zOptionalText(40),
    paymentMode: z.enum(["NONE", "DEPOSIT", "FULL"]),
    depositType: z.enum(["FIXED", "PERCENT"]).default("PERCENT"),
    depositValue: z.coerce.number().int().min(0).default(0),
    isActive: zCheckbox,
    branchIds: zUuidArray,
  })
  .superRefine((v, ctx) => {
    if (v.discountPrice !== undefined && v.discountPrice > v.price) {
      ctx.addIssue({ code: "custom", path: ["discountPrice"], message: "Harga diskon tidak boleh melebihi harga normal" });
    }
    if (v.paymentMode === "DEPOSIT") {
      if (v.depositValue <= 0) ctx.addIssue({ code: "custom", path: ["depositValue"], message: "Isi nilai deposit" });
      if (v.depositType === "PERCENT" && v.depositValue > 100) ctx.addIssue({ code: "custom", path: ["depositValue"], message: "Maksimal 100%" });
      if (v.depositType === "FIXED" && v.depositValue > (v.discountPrice ?? v.price)) ctx.addIssue({ code: "custom", path: ["depositValue"], message: "Deposit melebihi harga layanan" });
    }
    if (v.capacity > 1 && v.resourceType) {
      ctx.addIssue({ code: "custom", path: ["resourceType"], message: "Layanan grup (kapasitas > 1) tidak memakai resource eksklusif" });
    }
    if (v.maxPartySize > v.capacity && v.capacity > 1) {
      ctx.addIssue({ code: "custom", path: ["maxPartySize"], message: "Tidak boleh melebihi kapasitas" });
    }
  });

export const serviceCategorySchema = z.object({ id: optionalId, name: z.string().trim().min(2).max(60) });

export const resourceSchema = z.object({
  id: optionalId,
  branchId: zId,
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(2).max(40).toLowerCase(),
  capacity: z.coerce.number().int().min(1).max(500),
  isActive: zCheckbox,
});
