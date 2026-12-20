import { z } from "zod";
import { zCheckbox, zId, zOptionalText, zTime } from "~/lib/validation/common";
import { emptyToUndefined } from "~/lib/validation/common";

export const branchSchema = z.object({
  id: z.preprocess(emptyToUndefined, zId.optional()),
  name: z.string().trim().min(2).max(80),
  address: zOptionalText(250),
  city: zOptionalText(80),
  phone: z.preprocess(emptyToUndefined, z.string().trim().max(20).optional()),
  latitude: z.preprocess(emptyToUndefined, z.coerce.number().min(-90).max(90).optional()),
  longitude: z.preprocess(emptyToUndefined, z.coerce.number().min(-180).max(180).optional()),
  timezone: z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]).default("Asia/Jakarta"),
  isActive: zCheckbox,
});

const dayRow = (d: number) =>
  z
    .object({
      [`open_${d}`]: zTime.catch("09:00"),
      [`close_${d}`]: zTime.catch("17:00"),
      [`closed_${d}`]: zCheckbox,
    })
    .passthrough();

export const hoursSchema = z
  .object({ branchId: zId })
  .passthrough()
  .superRefine((raw, ctx) => {
    const r = raw as Record<string, unknown>;
    for (let d = 0; d < 7; d++) {
      const closed = r[`closed_${d}`] === "on";
      if (closed) continue;
      const o = String(r[`open_${d}`] ?? "");
      const c = String(r[`close_${d}`] ?? "");
      if (!/^\d{2}:\d{2}$/.test(o) || !/^\d{2}:\d{2}$/.test(c) || o >= c) {
        ctx.addIssue({ code: "custom", path: [`open_${d}`], message: "Jam buka harus sebelum jam tutup" });
      }
    }
  });
void dayRow;
