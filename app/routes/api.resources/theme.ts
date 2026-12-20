import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { serializeTheme } from "~/lib/theme.server";
import { assertSameOrigin } from "~/lib/validation/form.server";

export async function action({ request }: ActionFunctionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const theme = form.get("theme") === "light" ? "light" : "dark";
  return json({ ok: true }, { headers: { "Set-Cookie": await serializeTheme(theme) } });
}
