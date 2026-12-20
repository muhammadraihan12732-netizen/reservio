/**
 * Antrean event ringan in-process (tanpa broker eksternal).
 * Event disimpan terbatas di memori lalu dikuras oleh consumer (mis. structured logger).
 */

export type QueuedEvent<T> = {
  id: number;
  type: string;
  payload: T;
  enqueuedAt: number;
};

export type QueueStats = {
  queued: number;
  processed: number;
  dropped: number;
  totalEnqueued: number;
  maxSize: number;
  lastEnqueuedAt: string | null;
  lastProcessedAt: string | null;
};

export class InMemoryEventQueue<T = Record<string, unknown>> {
  private readonly items: Array<QueuedEvent<T>> = [];
  private seq = 0;
  private processed = 0;
  private dropped = 0;
  private totalEnqueued = 0;
  private lastEnqueuedAt = 0;
  private lastProcessedAt = 0;
  private readonly maxSize: number;
  private readonly nowFn: () => number;

  constructor(options: { maxSize?: number; now?: () => number } = {}) {
    this.maxSize = Math.max(1, options.maxSize ?? 250);
    this.nowFn = options.now ?? (() => Date.now());
  }

  enqueue(type: string, payload: T): QueuedEvent<T> {
    const now = this.nowFn();
    const event: QueuedEvent<T> = { id: ++this.seq, type, payload, enqueuedAt: now };
    this.totalEnqueued++;
    this.lastEnqueuedAt = now;
    this.items.push(event);
    while (this.items.length > this.maxSize) {
      this.items.shift();
      this.dropped++;
    }
    return event;
  }

  /** Mengambil semua event yang menunggu (FIFO). */
  drain(limit = this.maxSize): Array<QueuedEvent<T>> {
    const n = Math.max(0, Math.min(limit, this.items.length));
    if (n === 0) return [];
    const out = this.items.splice(0, n);
    this.processed += out.length;
    this.lastProcessedAt = this.nowFn();
    return out;
  }

  peek(limit = 20): Array<QueuedEvent<T>> {
    return this.items.slice(-Math.max(0, limit)).reverse();
  }

  get size(): number {
    return this.items.length;
  }

  stats(): QueueStats {
    return {
      queued: this.items.length,
      processed: this.processed,
      dropped: this.dropped,
      totalEnqueued: this.totalEnqueued,
      maxSize: this.maxSize,
      lastEnqueuedAt: this.lastEnqueuedAt ? new Date(this.lastEnqueuedAt).toISOString() : null,
      lastProcessedAt: this.lastProcessedAt ? new Date(this.lastProcessedAt).toISOString() : null,
    };
  }

  clear(): void {
    this.items.length = 0;
  }
}

/** Antrean event bersama untuk insights (export dibuat, pencarian dijalankan, dsb.). */
export const insightsEvents = new InMemoryEventQueue<Record<string, unknown>>({ maxSize: 300 });
