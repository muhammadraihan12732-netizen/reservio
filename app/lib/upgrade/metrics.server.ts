/**
 * [FILE BARU] Metrics collector ringan in-process.
 * Mencatat counter, gauge, dan histogram sederhana tanpa dependensi eksternal.
 * Dipakai oleh health endpoint dan admin dashboard untuk diagnostik.
 */

type MetricType = "counter" | "gauge" | "histogram";

type CounterEntry = { type: "counter"; value: number; updatedAt: number };
type GaugeEntry = { type: "gauge"; value: number; updatedAt: number };
type HistogramEntry = {
  type: "histogram";
  count: number;
  sum: number;
  min: number;
  max: number;
  buckets: number[]; // sorted ascending boundaries
  counts: number[];  // count per bucket
  updatedAt: number;
};

type MetricEntry = CounterEntry | GaugeEntry | HistogramEntry;

const store = new Map<string, MetricEntry>();

// ───────────────────────── Counter ─────────────────────────

/** Tambah nilai counter (hanya naik). */
export function counterInc(name: string, by = 1): void {
  const e = store.get(name) as CounterEntry | undefined;
  store.set(name, {
    type: "counter",
    value: (e?.value ?? 0) + by,
    updatedAt: Date.now(),
  });
}

/** Baca nilai counter. */
export function counterGet(name: string): number {
  return (store.get(name) as CounterEntry | undefined)?.value ?? 0;
}

// ───────────────────────── Gauge ─────────────────────────

/** Set nilai gauge (naik/turun). */
export function gaugeSet(name: string, value: number): void {
  store.set(name, { type: "gauge", value, updatedAt: Date.now() });
}

export function gaugeInc(name: string, by = 1): void {
  const e = store.get(name) as GaugeEntry | undefined;
  gaugeSet(name, (e?.value ?? 0) + by);
}

export function gaugeDec(name: string, by = 1): void {
  const e = store.get(name) as GaugeEntry | undefined;
  gaugeSet(name, (e?.value ?? 0) - by);
}

export function gaugeGet(name: string): number {
  return (store.get(name) as GaugeEntry | undefined)?.value ?? 0;
}

// ───────────────────────── Histogram ─────────────────────────

const DEFAULT_BUCKETS = [5, 25, 50, 100, 250, 500, 1000, 2500, 5000];

/** Rekam observasi ke histogram (mis. durasi request ms). */
export function histogramObserve(
  name: string,
  value: number,
  buckets: number[] = DEFAULT_BUCKETS,
): void {
  const e = (store.get(name) as HistogramEntry | undefined) ?? {
    type: "histogram" as const,
    count: 0,
    sum: 0,
    min: Infinity,
    max: -Infinity,
    buckets: [...buckets].sort((a, b) => a - b),
    counts: new Array<number>(buckets.length).fill(0),
    updatedAt: 0,
  };

  e.count++;
  e.sum += value;
  if (value < e.min) e.min = value;
  if (value > e.max) e.max = value;
  for (let i = 0; i < e.buckets.length; i++) {
    if (value <= e.buckets[i]!) e.counts[i]!++;
  }
  e.updatedAt = Date.now();
  store.set(name, e);
}

export function histogramGet(name: string): HistogramEntry | null {
  return (store.get(name) as HistogramEntry | undefined) ?? null;
}

export function histogramAvg(name: string): number {
  const e = histogramGet(name);
  if (!e || e.count === 0) return 0;
  return Math.round(e.sum / e.count);
}

// ───────────────────────── Snapshot ─────────────────────────

export type MetricsSnapshot = {
  ts: string;
  entries: Array<{ name: string } & MetricEntry>;
};

/** Ambil snapshot semua metrik (untuk health endpoint atau admin). */
export function getMetricsSnapshot(): MetricsSnapshot {
  const entries: Array<{ name: string } & MetricEntry> = [];
  for (const [name, entry] of store) {
    entries.push({ name, ...entry });
  }
  return { ts: new Date().toISOString(), entries };
}

/** Reset semua metrik (hanya untuk test). */
export function __resetMetrics(): void {
  store.clear();
}

// ───────────────────────── Middleware helper ─────────────────────────

/**
 * Ukur durasi fungsi dan rekam ke histogram + counter.
 * Contoh: const result = await measureAsync("db.query.bookings", () => db.booking.findMany(...))
 */
export async function measureAsync<T>(
  name: string,
  fn: () => Promise<T>,
): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    const ms = Date.now() - start;
    histogramObserve(`${name}.duration_ms`, ms);
    counterInc(`${name}.ok`);
    return result;
  } catch (err) {
    const ms = Date.now() - start;
    histogramObserve(`${name}.duration_ms`, ms);
    counterInc(`${name}.error`);
    throw err;
  }
}
