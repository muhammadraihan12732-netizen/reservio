import { useNavigate } from "@remix-run/react";
import { lazy, Suspense, useCallback, useRef } from "react";
import { Skeleton } from "~/components/ui/skeleton";
import { useHydrated } from "~/hooks/use-hydrated";
import type { CalendarEventDTO } from "~/types";

const FullCalendarImpl = lazy(() => import("./full-calendar-impl"));

export type CalendarScope = "business" | "customer";

/**
 * Kalender harian/mingguan/bulanan. Event dimuat dari resource route sesuai rentang yang tampil,
 * jadi hanya data yang dibutuhkan yang diambil. Hanya dirender di klien.
 */
export function BookingCalendar({ scope, branchId, staffId, timezone = "Asia/Jakarta" }: { scope: CalendarScope; branchId?: string; staffId?: string; timezone?: string }) {
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const params = useRef({ scope, branchId, staffId });
  params.current = { scope, branchId, staffId };

  const loadEvents = useCallback(async (from: string, to: string): Promise<CalendarEventDTO[]> => {
    const q = new URLSearchParams({ scope: params.current.scope, from, to });
    if (params.current.branchId) q.set("branchId", params.current.branchId);
    if (params.current.staffId) q.set("staffId", params.current.staffId);
    const res = await fetch(`/api/resources/calendar-events?${q}`, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("Gagal memuat jadwal");
    return (await res.json()) as CalendarEventDTO[];
  }, []);

  const fallback = <Skeleton className="h-[560px] rounded-xl" />;
  if (!hydrated) return fallback;
  return (
    <Suspense fallback={fallback}>
      <FullCalendarImpl key={`${scope}-${branchId ?? ""}-${staffId ?? ""}`} timezone={timezone} loadEvents={loadEvents} onOpen={(url) => navigate(url)} />
    </Suspense>
  );
}
