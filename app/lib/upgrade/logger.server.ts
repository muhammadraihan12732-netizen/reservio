/**
 * Structured logging in-memory (ring buffer) untuk lapisan v5.
 * Mencatat timestamp, endpoint, metode, status, durasi, dan event tanpa PII.
 */
import { redactSecrets } from "~/lib/upgrade/sanitize";

export type LogLevel = "debug" | "info" | "warn" | "error";

export type StructuredLogEntry = {
  ts: string;
  level: LogLevel;
  event: string;
  requestId?: string;
  endpoint?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  meta?: Record<string, string | number | boolean | null>;
};

const MAX_LOGS = 400;
const buffer: StructuredLogEntry[] = [];
const counters: Record<LogLevel, number> = { debug: 0, info: 0, warn: 0, error: 0 };
let lastErrorAt: string | null = null;

const SENSITIVE_META_KEYS = /^(q|query|email|phone|name|token|password|secret|cookie|authorization)$/i;

function cleanMeta(meta: Record<string, unknown> | undefined): Record<string, string | number | boolean | null> | undefined {
  if (!meta) return undefined;
  const out: Record<string, string | number | boolean | null> = {};
  let count = 0;
  for (const [k, v] of Object.entries(meta)) {
    if (count >= 16) break;
    if (SENSITIVE_META_KEYS.test(k)) continue;
    if (v === null || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
      count++;
    } else if (typeof v === "string") {
      out[k] = redactSecrets(v).slice(0, 160);
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

export function logStructured(level: LogLevel, event: string, fields: Omit<StructuredLogEntry, "ts" | "level" | "event"> = {}): StructuredLogEntry {
  const entry: StructuredLogEntry = {
    ts: new Date().toISOString(),
    level,
    event: event.slice(0, 80),
    requestId: fields.requestId,
    endpoint: fields.endpoint?.slice(0, 160),
    method: fields.method,
    status: fields.status,
    durationMs: fields.durationMs,
    meta: cleanMeta(fields.meta as Record<string, unknown> | undefined),
  };
  buffer.push(entry);
  counters[level]++;
  if (entry.level === "error") lastErrorAt = entry.ts;
  while (buffer.length > MAX_LOGS) buffer.shift();
  return entry;
}

export function getRecentLogs(limit = 30): StructuredLogEntry[] {
  const n = Math.max(1, Math.min(limit, MAX_LOGS));
  return buffer.slice(-n).reverse();
}

export type LogStats = {
  total: number;
  byLevel: Record<LogLevel, number>;
  bufferSize: number;
  maxBuffer: number;
  lastErrorAt: string | null;
};

export function getLogStats(): LogStats {
  return {
    total: counters.debug + counters.info + counters.warn + counters.error,
    byLevel: { ...counters },
    bufferSize: buffer.length,
    maxBuffer: MAX_LOGS,
    lastErrorAt,
  };
}

/** Khusus test: kosongkan buffer & counter. */
export function __resetLogs(): void {
  buffer.length = 0;
  counters.debug = 0;
  counters.info = 0;
  counters.warn = 0;
  counters.error = 0;
  lastErrorAt = null;
}
