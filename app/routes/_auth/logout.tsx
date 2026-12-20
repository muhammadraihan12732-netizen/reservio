import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { destroySession } from "~/lib/auth.server";
import { assertSameOrigin } from "~/lib/validation/form.server";

// Logout hanya lewat POST (+ cek origin) agar tidak bisa dipicu oleh <img src="/logout"> dari situs lain.
export async function action({ request }: ActionFunctionArgs) {
  assertSameOrigin(request);
  return destroySession(request, "/login");
}

export function loader(_: LoaderFunctionArgs) {
  return redirect("/");
}
