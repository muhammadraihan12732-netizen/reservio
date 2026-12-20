/**
 * [FILE BARU] Endpoint diagnostik/metrics untuk Super Admin.
 * GET /api/resources/metrics — mengembalikan snapshot semua metrik internal.
 */
import type { LoaderFunctionArgs } from "@remix-run/node";
import { requireSuperAdmin } from "~/lib/auth.server";
import { getMetricsSnapshot } from "~/lib/upgrade/metrics.server";
import { getLogStats, getRecentLogs } from "~/lib/upgrade/logger.server";
import { insightsEvents } from "~/lib/upgrade/event-queue";
import { insightsCache } from "~/lib/upgrade/cache";
import { rateLimitStats } from "~/lib/rate-limit.server";
import { dbHealthCheck } from "~/lib/db.server";
import { apiJson, handleInsightsApi } from "~/lib/upgrade/api.server";

export async function loader({ request }: LoaderFunctionArgs) {
  return handleInsightsApi(request, { name: "metrics", limit: 30, windowMs: 60_000 }, async (ctx) => {
    // Hanya Super Admin yang boleh akses
    await requireSuperAdmin(request);

    const [dbHealth, metrics] = await Promise.all([
      dbHealthCheck(),
      Promise.resolve(getMetricsSnapshot()),
    ]);

    const url = new URL(request.url);
    const includeLogs = url.searchParams.get("logs") === "1";
    const logLimit = Math.min(50, Math.max(1, Number(url.searchParams.get("logLimit") ?? 20)));

    return apiJson(
      {
        db: dbHealth,
        metrics,
        logs: {
          stats: getLogStats(),
          recent: includeLogs ? getRecentLogs(logLimit) : [],
        },
        queue: insightsEvents.stats(),
        cache: insightsCache.stats(),
        rateLimit: rateLimitStats(),
        process: {
          uptime: Math.round(process.uptime()),
          memMb: Math.round(process.memoryUsage().rss / 1_048_576),
          heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1_048_576),
          pid: process.pid,
        },
      },
      { requestId: ctx.requestId },
    );
  });
}
