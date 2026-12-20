import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { requireUser, setActiveBusinessHeader } from "~/lib/auth.server";
import { assertSameOrigin } from "~/lib/validation/form.server";
import { zId } from "~/lib/validation/common";

/** Ganti bisnis aktif — hanya bisnis yang pengguna jadi anggotanya. */
export async function action({ request }: ActionFunctionArgs) {
  assertSameOrigin(request);
  const user = await requireUser(request);
  const id = zId.safeParse((await request.formData()).get("businessId"));
  const target = id.success ? user.memberships.find((m) => m.businessId === id.data) : undefined;
  if (!target) throw new Response("Bisnis tidak ditemukan.", { status: 404 });
  return redirect("/business", { headers: { "Set-Cookie": await setActiveBusinessHeader(target.businessId) } });
}

export const loader = (_: LoaderFunctionArgs) => redirect("/business");
