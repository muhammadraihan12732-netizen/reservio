import { CalendarX2, Loader2 } from "lucide-react";
import { DateTime } from "luxon";
import { useEffect, useMemo, useRef, useState } from "react";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils/cn";
import { formatTime } from "~/lib/utils/format";
import type { SlotDTO } from "~/types";

type Props = {
  businessId: string; branchId: string; serviceId: string; staffId: string; partySize: number;
  timezone: string; maxAdvanceDays: number;
  value: SlotDTO | null; onChange: (slot: SlotDTO | null) => void;
};

type Resp = { slots: SlotDTO[]; reason: string | null };

/** Pemilih tanggal + jam. Slot diambil dari server (hanya tampilan; server memvalidasi ulang saat booking dibuat). */
export function SlotPicker({ businessId, branchId, serviceId, staffId, partySize, timezone, maxAdvanceDays, value, onChange }: Props) {
  const today = useMemo(() => DateTime.now().setZone(timezone).startOf("day"), [timezone]);
  const days = useMemo(() => Array.from({ length: Math.min(maxAdvanceDays + 1, 60) }, (_, i) => today.plus({ days: i })), [today, maxAdvanceDays]);
  const [date, setDate] = useState(today.toISODate()!);
  const [state, setState] = useState<{ loading: boolean; slots: SlotDTO[]; reason: string | null; error: boolean }>({ loading: true, slots: [], reason: null, error: false });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: false }));
    onChangeRef.current(null);
    const qs = new URLSearchParams({ businessId, branchId, serviceId, date, partySize: String(partySize), ...(staffId ? { staffId } : {}) });
    fetch(`/api/resources/availability?${qs}`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as Resp;
        setState({ loading: false, slots: d.slots, reason: d.reason, error: false });
      })
      .catch((e) => { if (e?.name !== "AbortError") setState({ loading: false, slots: [], reason: null, error: true }); });
    return () => ctrl.abort();
  }, [businessId, branchId, serviceId, staffId, partySize, date]);

  const stripRef = useRef<HTMLDivElement>(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div ref={stripRef} className="flex flex-1 gap-2 overflow-x-auto pb-2" role="listbox" aria-label="Pilih tanggal">
          {days.slice(0, 21).map((d) => {
            const iso = d.toISODate()!;
            const active = iso === date;
            return (
              <button key={iso} type="button" role="option" aria-selected={active} onClick={() => setDate(iso)}
                className={cn("flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 transition-colors", active ? "border-primary bg-primary text-primary-foreground shadow-glow" : "border-border bg-card/60 hover:border-primary/50")}>
                <span className="text-[11px] uppercase opacity-80">{d.setLocale("id").toFormat("ccc")}</span>
                <span className="text-lg font-bold leading-tight">{d.day}</span>
                <span className="text-[11px] opacity-80">{d.setLocale("id").toFormat("LLL")}</span>
              </button>
            );
          })}
        </div>
        <div className="w-40 shrink-0">
          <Input type="date" aria-label="Pilih tanggal lain" value={date} min={today.toISODate()!} max={days[days.length - 1]?.toISODate() ?? undefined} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
      </div>

      <div aria-live="polite">
        {state.loading ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : state.error ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Gagal memuat jadwal. Muat ulang halaman atau pilih tanggal lain.</p>
        ) : state.slots.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-8 text-center">
            <CalendarX2 className="size-8 text-muted-foreground" /><p className="text-sm text-muted-foreground">{state.reason ?? "Tidak ada slot pada tanggal ini."}</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5" role="radiogroup" aria-label="Pilih jam">
            {state.slots.map((s) => {
              const active = value?.startsAt === s.startsAt;
              return (
                <button key={s.startsAt + (s.staffId ?? "")} type="button" role="radio" aria-checked={active} onClick={() => onChange(s)}
                  className={cn("rounded-lg border px-2 py-2 text-sm font-medium transition-colors", active ? "border-primary bg-primary/20 text-primary" : "border-border bg-card/60 hover:border-primary/50")}>
                  {formatTime(s.startsAt, timezone)}
                  {s.spotsLeft > 1 && <span className="block text-[10px] font-normal text-muted-foreground">{s.spotsLeft} tersisa</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {state.loading && <p className="sr-only"><Loader2 className="animate-spin" /> Memuat jadwal…</p>}
    </div>
  );
}
