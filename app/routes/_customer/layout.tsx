import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Outlet, useLoaderData } from "@remix-run/react";
import { AppShell } from "~/components/dashboard/app-shell";
import { requireUser, userCan } from "~/lib/auth.server";
import { CUSTOMER_NAV } from "~/lib/constants/navigation";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  return json({
    user: { fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl, isAdmin: userCan(user, "platform:manage"), hasBusiness: user.memberships.length > 0 },
    emailVerified: user.emailVerified,
  });
}

export default function CustomerLayout() {
  const { user } = useLoaderData<typeof loader>();
  return (
    <AppShell area="customer" areaLabel="Akun Saya" nav={CUSTOMER_NAV} user={user}>
      <Outlet />
    </AppShell>
  );
}
