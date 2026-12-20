import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { requireUser } from "~/lib/auth.server";
import { assertSameOrigin } from "~/lib/validation/form.server";
import { latestNotifications, markAllRead, markRead } from "~/modules/notifications/notifications.server";
import { zId } from "~/lib/validation/common";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  return json(await latestNotifications(user.id), { headers: { "Cache-Control": "private, no-store" } });
}

export async function action({ request }: ActionFunctionArgs) {
  assertSameOrigin(request);
  const user = await requireUser(request);
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent === "read-all") await markAllRead(user.id);
  else if (intent === "read") {
    const id = zId.safeParse(form.get("id"));
    if (id.success) await markRead(user.id, id.data);
  }
  return json({ ok: true });
}
