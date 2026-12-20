import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Outlet, useLoaderData } from "@remix-run/react";
import { AppShell } from "~/components/dashboard/app-shell";
import { requireSuperAdmin } from "~/lib/auth.server";
import { ADMIN_NAV } from "~/lib/constants/navigation";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireSuperAdmin(request);
  return json({ user: { fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl, isAdmin: true, hasBusiness: user.memberships.length > 0 } });
}

export default function AdminLayout() {
  const d = useLoaderData<typeof loader>();
  return (
    <AppShell area="admin" areaLabel="Super Admin" nav={ADMIN_NAV} user={d.user}>
      <Outlet />
    </AppShell>
  );
}
