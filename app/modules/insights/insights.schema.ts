import { z } from "zod";
import { validateDateRange } from "~/lib/upgrade/query";

export const INSIGHT_SCOPES = ["all", "bookings", "services", "customers", "reviews", "staff"] as const;
export type InsightScope = (typeof INSIGHT_SCOPES)[number];
export type InsightType = Exclude<InsightScope, "all">;

export const INSIGHT_SORTS = ["relevance", "recent", "oldest", "amount_desc", "amount_asc"] as const;
export type InsightSort = (typeof INSIGHT_SORTS)[number];

export const MEDIA_KINDS = ["all", "image", "video", "audio", "document"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaKindConcrete = Exclude<MediaKind, "all">;

export const MEDIA_SORTS = ["recent", "oldest", "largest", "smallest"] as const;
export type MediaSort = (typeof MEDIA_SORTS)[number];

export const EXPORT_FORMATS = ["json", "csv"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_SCOPES = ["all", "bookings", "services", "customers", "reviews", "media"] as const;
export type ExportScope = (typeof EXPORT_SCOPES)[number];

const dateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD")
  .optional();

const emptyToUndef = (v: unknown) => (v === "" || v === null ? undefined : v);
const optText = (max: number) => z.preprocess(emptyToUndef, z.string().trim().max(max).optional());
const optDate = z.preprocess(emptyToUndef, dateString);
const csvText = (max = 200) => z.preprocess(emptyToUndef, z.string().trim().max(max).optional());

export const overviewQuerySchema = z
  .object({
    days: z.preprocess(emptyToUndef, z.coerce.number().int().min(1).max(90).default(30)),
  })
  .strict();

export const searchQuerySchema = z
  .object({
    q: optText(120),
    types: csvText(200),
    sort: z.preprocess(emptyToUndef, z.enum(INSIGHT_SORTS).default("relevance")),
    status: optText(32),
    from: optDate,
    to: optDate,
    page: z.preprocess(emptyToUndef, z.coerce.number().int().min(1).max(10_000).default(1)),
    pageSize: z.preprocess(emptyToUndef, z.coerce.number().int().min(1).max(50).default(8)),
  })
  .strict()
  .superRefine((val, ctx) => {
    const r = validateDateRange(val.from, val.to);
    if (!r.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [r.code === "INVALID_TO" ? "to" : "from"], message: r.message });
  });

export const mediaQuerySchema = z
  .object({
    q: optText(100),
    kind: z.preprocess(emptyToUndef, z.enum(MEDIA_KINDS).default("all")),
    mime: optText(60),
    minSize: z.preprocess(emptyToUndef, z.coerce.number().int().min(0).max(100_000_000).optional()),
    maxSize: z.preprocess(emptyToUndef, z.coerce.number().int().min(0).max(100_000_000).optional()),
    from: optDate,
    to: optDate,
    page: z.preprocess(emptyToUndef, z.coerce.number().int().min(1).max(10_000).default(1)),
    pageSize: z.preprocess(emptyToUndef, z.coerce.number().int().min(1).max(60).default(8)),
    sort: z.preprocess(emptyToUndef, z.enum(MEDIA_SORTS).default("recent")),
  })
  .strict()
  .superRefine((val, ctx) => {
    const r = validateDateRange(val.from, val.to);
    if (!r.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [r.code === "INVALID_TO" ? "to" : "from"], message: r.message });
    if (val.minSize !== undefined && val.maxSize !== undefined && val.minSize > val.maxSize) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["maxSize"], message: "Ukuran maksimum tidak boleh lebih kecil dari ukuran minimum." });
    }
  });

export const exportBodySchema = z
  .object({
    format: z.enum(EXPORT_FORMATS),
    scope: z.enum(EXPORT_SCOPES),
    from: optDate,
    to: optDate,
  })
  .strict()
  .superRefine((val, ctx) => {
    const r = validateDateRange(val.from, val.to);
    if (!r.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [r.code === "INVALID_TO" ? "to" : "from"], message: r.message });
    if (val.format === "csv" && val.scope === "all") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["scope"], message: "Ekspor CSV memerlukan satu cakupan (bookings/services/customers/reviews/media)." });
    }
  });

export type OverviewQuery = z.infer<typeof overviewQuerySchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
export type MediaQuery = z.infer<typeof mediaQuerySchema>;
export type ExportBody = z.infer<typeof exportBodySchema>;

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
