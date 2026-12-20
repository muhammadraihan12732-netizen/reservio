/**
 * Cache TTL + LRU berbatas untuk proses-local (tanpa Redis).
 * Dipakai untuk cache ringkasan, hasil pencarian, dan katalog media insights.
 */

export type CacheStats = {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  evictions: number;
  expired: number;
  defaultTtlMs: number;
};

type Entry<T> = { value: T; expiresAt: number };

export class TtlLruCache<T> {
  private readonly map = new Map<string, Entry<T>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private expired = 0;
  private nowFn: () => number;

  constructor(options: { maxEntries?: number; defaultTtlMs?: number; now?: () => number } = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 200);
    this.defaultTtlMs = Math.max(0, options.defaultTtlMs ?? 30_000);
    this.nowFn = options.now ?? (() => Date.now());
  }

  get(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    if (entry.expiresAt <= this.nowFn()) {
      this.map.delete(key);
      this.expired++;
      this.misses++;
      return undefined;
    }
    // Sentuh agar menjadi paling baru (LRU).
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits++;
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expiresAt: this.nowFn() + Math.max(0, ttlMs) });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next();
      if (oldest.done) break;
      this.map.delete(oldest.value);
      this.evictions++;
    }
  }

  delete(key: string): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  /** Ambil dari cache atau muat ulang lalu simpan. Loader yang melempar tidak di-cache. */
  async wrap(key: string, loader: () => Promise<T>, ttlMs = this.defaultTtlMs): Promise<{ value: T; cacheHit: boolean }> {
    const cached = this.get(key);
    if (cached !== undefined) return { value: cached, cacheHit: true };
    const value = await loader();
    this.set(key, value, ttlMs);
    return { value, cacheHit: false };
  }

  stats(): CacheStats {
    // Bersihkan entri kedaluwarsa agar ukuran akurat.
    const now = this.nowFn();
    for (const [k, e] of this.map) {
      if (e.expiresAt <= now) {
        this.map.delete(k);
        this.expired++;
      }
    }
    return {
      size: this.map.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      expired: this.expired,
      defaultTtlMs: this.defaultTtlMs,
    };
  }

  resetStats(): void {
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
    this.expired = 0;
  }
}

/** Cache bersama untuk modul insights (per proses). */
export const insightsCache = new TtlLruCache<unknown>({ maxEntries: 300, defaultTtlMs: 30_000 });
