import type { Pagination } from "~/types";

export function paginate(page: number, pageSize = 20) {
  const safePage = Math.max(1, Math.floor(page || 1));
  return { skip: (safePage - 1) * pageSize, take: pageSize, page: safePage, pageSize };
}

export function pageMeta(page: number, pageSize: number, total: number): Pagination {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
