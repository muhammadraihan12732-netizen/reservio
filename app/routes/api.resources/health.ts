import { json } from "@remix-run/node";
import { dbHealthCheck } from "~/lib/db.server";
import { rateLimitStats } from "~/lib/rate-limit.server";
import { getLogStats } from "~/lib/upgrade/logger.server";
import { insightsEvents } from "~/lib/upgrade/event-queue";
import { UPGRADE_VERSION } from "~/lib/upgrade/security-headers";

/** Health check untuk Docker/load balancer. Tidak membocorkan detail internal. */
export async function loader() {
  const dbHealth = await dbHealthCheck();

  if (!dbHealth.ok) {
    return json(
      { status: "error", db: "unreachable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Detail tambahan hanya di development
  const isDevMode = process.env.NODE_ENV === "development";
  const extra = isDevMode
    ? {
        version: UPGRADE_VERSION,
        dbLatencyMs: dbHealth.latencyMs,
        rateLimit: rateLimitStats(),
        logs: getLogStats(),
        queue: insightsEvents.stats(),
        uptime: Math.round(process.uptime()),
        memMb: Math.round(process.memoryUsage().rss / 1_048_576),
      }
    : undefined;

  return json(
    { status: "ok", ...(extra ?? {}) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
