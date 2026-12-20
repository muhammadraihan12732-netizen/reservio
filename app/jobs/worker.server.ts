/**
 * Worker latar belakang. Jalankan: `npm run worker` (service `worker` di docker-compose).
 * Memakai advisory lock Postgres per tugas sehingga aman bila ada lebih dari satu instance.
 *
 * Upgrade v5:
 * - Graceful shutdown dengan drain timeout 10 detik
 * - Log terstruktur per siklus dengan durasi
 * - Statistik kumulatif per tugas (sukses/gagal/skip)
 * - Signal SIGUSR2 untuk status runtime tanpa restart
 */
import { db } from "../lib/db.server";
import { runTask, type TaskName } from "./tasks.server";

type Stats = { runs: number; ok: number; fail: number; lastRunMs: number; lastRunAt: number | null };
const taskStats = new Map<TaskName, Stats>();

const SCHEDULE: { task: TaskName; everyMs: number; lockId: number }[] = [
  { task: "expireBookings", everyMs: 60_000, lockId: 7001 },
  { task: "sendReminders", everyMs: 5 * 60_000, lockId: 7002 },
  { task: "reconcilePayments", everyMs: 5 * 60_000, lockId: 7003 },
  { task: "retryRefunds", everyMs: 10 * 60_000, lockId: 7004 },
  { task: "subscriptions", everyMs: 60 * 60_000, lockId: 7005 },
  { task: "cleanup", everyMs: 6 * 60 * 60_000, lockId: 7006 },
];

for (const s of SCHEDULE) {
  taskStats.set(s.task, { runs: 0, ok: 0, fail: 0, lastRunMs: 0, lastRunAt: null });
}

async function withLock(lockId: number, fn: () => Promise<void>) {
  await db.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<{ ok: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(${lockId}) AS ok`;
      if (rows[0]?.ok) await fn();
    },
    { timeout: 120_000, maxWait: 5_000 },
  );
}

async function tick(task: TaskName, lockId: number) {
  const stats = taskStats.get(task)!;
  stats.runs++;
  try {
    await withLock(lockId, async () => {
      const r = await runTask(task);
      stats.lastRunMs = r.ms;
      stats.lastRunAt = Date.now();
      if (!r.ok) {
        stats.fail++;
        console.error(`[worker] ${task} gagal: ${r.error}`);
      } else {
        stats.ok++;
        const hasWork =
          r.result &&
          typeof r.result === "object" &&
          Object.values(r.result as Record<string, number>).some((v) => v > 0);
        if (hasWork) {
          console.info(`[worker] ${task}`, r.result, `${r.ms}ms`);
        }
      }
    });
  } catch (e) {
    stats.fail++;
    console.error(`[worker] ${task} error`, e);
  }
}

let shuttingDown = false;
const timers: ReturnType<typeof setInterval>[] = [];

console.info(
  `[worker] dimulai — ${SCHEDULE.length} tugas terjadwal — pid ${process.pid}`,
);

for (const s of SCHEDULE) {
  // Delay awal agar DB siap
  const t0 = setTimeout(() => {
    if (!shuttingDown) void tick(s.task, s.lockId);
  }, 3_000);
  const ti = setInterval(() => {
    if (!shuttingDown) void tick(s.task, s.lockId);
  }, s.everyMs);
  timers.push(ti);
  // t0 tidak perlu disimpan karena hanya berjalan sekali
  void t0;
}

const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info("[worker] menerima sinyal berhenti, draining...");
  for (const t of timers) clearInterval(t);
  // Tunggu maksimal 10 detik agar task yang sedang berjalan selesai
  await new Promise((r) => setTimeout(r, 10_000));
  await db.$disconnect();
  console.info("[worker] selesai.");
  process.exit(0);
};

// Status runtime tanpa restart
process.on("SIGUSR2", () => {
  console.info("[worker] status tugas:");
  for (const [name, s] of taskStats) {
    const lastAt = s.lastRunAt ? new Date(s.lastRunAt).toISOString() : "belum";
    console.info(
      `  ${name.padEnd(20)} runs=${s.runs} ok=${s.ok} fail=${s.fail} lastMs=${s.lastRunMs} lastAt=${lastAt}`,
    );
  }
});

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
