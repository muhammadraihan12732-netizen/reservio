import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { env } from "~/lib/env.server";
import { safeEqual } from "~/lib/utils/crypto.server";
import { runTask, TASKS, type TaskName } from "~/jobs/tasks.server";

/** Pemicu tugas terjadwal via HTTP (alternatif worker, mis. cron platform). Wajib header x-cron-secret. */
async function handle(request: Request, task: string | undefined) {
  const secret = request.headers.get("x-cron-secret") ?? "";
  if (!env.CRON_SECRET || !safeEqual(secret, env.CRON_SECRET)) throw new Response("Unauthorized", { status: 401 });
  if (!task || !Object.prototype.hasOwnProperty.call(TASKS, task)) throw new Response("Tugas tidak dikenal", { status: 404 });
  return json(await runTask(task as TaskName));
}

export const loader = ({ request, params }: LoaderFunctionArgs) => handle(request, params.task);
export const action = ({ request, params }: ActionFunctionArgs) => handle(request, params.task);
