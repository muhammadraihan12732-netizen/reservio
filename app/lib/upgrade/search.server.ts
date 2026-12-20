/**
 * [FILE BARU] Search helper server-side: multi-field fuzzy + pagination + filter dinamis.
 * Melengkapi fuzzy-search.ts (client/pure) dengan integrasi Prisma query builder.
 */
import type { Prisma } from "@prisma/client";
import { fuzzyScore } from "~/lib/upgrade/fuzzy-search";
import { buildPaginationMeta, parseIntParam, type PaginationMeta } from "~/lib/upgrade/query";
import { sanitizeText } from "~/lib/upgrade/sanitize";

export type SortDir = "asc" | "desc";

export type SearchOptions = {
  q?: string | null;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: SortDir;
  allowedSorts?: string[];
  defaultSort?: string;
  defaultDir?: SortDir;
};

export function parseSearchOptions(
  params: URLSearchParams,
  defaults: Partial<SearchOptions> = {},
): Required<SearchOptions> {
  const allowedSorts = defaults.allowedSorts ?? ["createdAt", "name", "updatedAt"];
  const defaultSort = defaults.defaultSort ?? "createdAt";
  const defaultDir: SortDir = defaults.defaultDir ?? "desc";

  const rawSort = params.get("sortBy") ?? defaultSort;
  const sortBy = allowedSorts.includes(rawSort) ? rawSort : defaultSort;
  const rawDir = params.get("sortDir") ?? defaultDir;
  const sortDir: SortDir = rawDir === "asc" ? "asc" : "desc";

  return {
    q: sanitizeText(params.get("q"), { maxLength: 120, collapseWhitespace: true }) || null,
    page: parseIntParam(params.get("page"), 1, 1, 9999),
    pageSize: parseIntParam(params.get("pageSize"), defaults.pageSize ?? 20, 1, 100),
    sortBy,
    sortDir,
    allowedSorts,
    defaultSort,
    defaultDir,
  };
}

/** Bangun klausa `orderBy` Prisma dari opsi pencarian. */
export function buildOrderBy(
  opts: Pick<Required<SearchOptions>, "sortBy" | "sortDir">,
): Record<string, SortDir> {
  return { [opts.sortBy]: opts.sortDir };
}

/** Hitung skip/take untuk Prisma dari opsi halaman. */
export function buildPaginate(opts: Pick<Required<SearchOptions>, "page" | "pageSize">): {
  skip: number;
  take: number;
} {
  const page = Math.max(1, opts.page);
  const size = Math.max(1, Math.min(100, opts.pageSize));
  return { skip: (page - 1) * size, take: size };
}

/** Filter array hasil DB dengan fuzzy score (dipakai saat DB tidak support full-text). */
export function fuzzyFilterItems<T>(
  items: T[],
  query: string,
  getFields: (item: T) => string[],
  threshold = 20,
): T[] {
  if (!query.trim()) return items;
  return items
    .map((item) => {
      const texts = getFields(item).join(" ");
      const { score, matched } = fuzzyScore(query, texts);
      return { item, score, matched };
    })
    .filter((x) => x.matched && x.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}

/** Bangun response pagination standar untuk loader. */
export function paginatedResponse<T>(
  items: T[],
  total: number,
  opts: Pick<Required<SearchOptions>, "page" | "pageSize">,
): { items: T[]; pagination: PaginationMeta } {
  return {
    items,
    pagination: buildPaginationMeta(total, opts.page, opts.pageSize),
  };
}

/**
 * Bangun filter `where` Prisma untuk pencarian teks (OR across string fields).
 * Hanya untuk string fields langsung di model (bukan nested).
 */
export function buildTextSearch(
  q: string | null | undefined,
  fields: string[],
): Prisma.StringFilter | undefined {
  if (!q?.trim()) return undefined;
  return { contains: q.trim(), mode: "insensitive" } as unknown as Prisma.StringFilter;
}

/**
 * Shorthand: bangun `where` dengan OR pencarian di beberapa field.
 * Contoh: buildOrSearch("salon", ["name","description"]) →
 *   { OR: [{ name: { contains: "salon", mode: "insensitive" } }, ...] }
 */
export function buildOrSearch(
  q: string | null | undefined,
  fields: string[],
): Record<string, unknown> {
  if (!q?.trim()) return {};
  const filter = { contains: q.trim(), mode: "insensitive" as const };
  return { OR: fields.map((f) => ({ [f]: filter })) };
}
