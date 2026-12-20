import { createCookie, redirect } from "@remix-run/node";
import { env } from "~/lib/env.server";

export type Flash = { type: "success" | "error" | "info"; message: string };

const flashCookie = createCookie("__rsv_flash", {
  httpOnly: true,
  sameSite: "lax",
  secure: env.isProd,
  path: "/",
  maxAge: 60,
  secrets: [env.SESSION_SECRET],
});

export async function redirectWithFlash(to: string, flash: Flash, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.append("Set-Cookie", await flashCookie.serialize(flash));
  return redirect(to, { ...init, headers });
}

export async function readFlash(request: Request): Promise<{ flash: Flash | null; clearCookie: string | null }> {
  const raw = await flashCookie.parse(request.headers.get("Cookie"));
  if (!raw || typeof raw !== "object") return { flash: null, clearCookie: null };
  const flash = raw as Flash;
  return { flash, clearCookie: await flashCookie.serialize("", { maxAge: 0 }) };
}
