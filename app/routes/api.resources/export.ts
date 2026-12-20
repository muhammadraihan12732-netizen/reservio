import type { LoaderFunctionArgs } from "@remix-run/node";
import { z } from "zod";
import { requireBusiness } from "~/lib/auth.server";
import { audit } from "~/lib/audit.server";
import { parseRange } from "~/modules/analytics/analytics.server";
import { buildDataset, datasetColumns, EXPORT_TYPES } from "~/modules/analytics/exports.server";
import { toCsv, toPdfTable, toXlsx } from "~/services/document.server";
import { emptyToUndefined } from "~/lib/validation/common";
import { rateLimit } from "~/lib/rate-limit.server";

const query = z.object({
  type: z.enum(EXPORT_TYPES),
  format: z.enum(["csv", "xlsx", "pdf"]),
  from: z.preprocess(emptyToUndefined, z.string().optional()),
  to: z.preprocess(emptyToUndefined, z.string().optional()),
  preset: z.preprocess(emptyToUndefined, z.string().optional()),
});

/** Ekspor laporan CSV / Excel / PDF. Dibatasi tenant & izin `report:export`. */
export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "report:export");
  if (!rateLimit(`export:${ctx.user.id}`, { limit: 20, windowMs: 60_000 }).ok) throw new Response("Terlalu banyak permintaan ekspor", { status: 429 });
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) throw new Response("Parameter tidak valid", { status: 400 });
  const q = parsed.data;

  const range = parseRange(q, ctx.timezone);
  const ds = await buildDataset(q.type, ctx.businessId, ctx.timezone, range);
  const cols = datasetColumns(ds);
  const base = `reservio-${q.type}-${range.fromDate}_${range.toDate}`;
  await audit({ actorId: ctx.user.id, businessId: ctx.businessId, action: "report.export", entity: "report", metadata: { type: q.type, format: q.format }, request });

  if (q.format === "csv") {
    return new Response(toCsv(cols, ds.rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"` } });
  }
  if (q.format === "xlsx") {
    const buf = await toXlsx(ds.sheet, cols, ds.rows);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}.xlsx"` } });
  }
  const generated = new Date().toLocaleString("id-ID", { timeZone: ctx.timezone });
  const pdf = await toPdfTable(ds.title, `${ctx.businessName} · dibuat ${generated}`, cols, ds.rows);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"` } });
}
