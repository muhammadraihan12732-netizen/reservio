import { createCookie } from "@remix-run/node";
import { env } from "~/lib/env.server";

export type Theme = "dark" | "light";

const themeCookie = createCookie("__rsv_theme", {
  httpOnly: false,
  sameSite: "lax",
  secure: env.isProd,
  path: "/",
  maxAge: 365 * 24 * 3600,
});

export async function getTheme(request: Request): Promise<Theme> {
  const v = await themeCookie.parse(request.headers.get("Cookie"));
  return v === "light" ? "light" : "dark";
}

export function serializeTheme(theme: Theme) {
  return themeCookie.serialize(theme);
}
