import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, Outlet, useLoaderData } from "@remix-run/react";
import { AlertTriangle, Gem } from "lucide-react";
import { AppShell } from "~/components/dashboard/app-shell";
import { Progress } from "~/components/ui/progress";
import { requireBusiness, userCan } from "~/lib/auth.server";
import { BUSINESS_NAV } from "~/lib/constants/navigation";
import { getEffectivePlan, getUsage } from "~/modules/subscriptions/subscriptions.server";
import { formatShortDate } from "~/lib/utils/format";

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request);
  const [eff, usage] = await Promise.all([getEffectivePlan(ctx.businessId), getUsage(ctx.businessId, ctx.timezone)]);
  const limit = eff.limits.bookingsPerMonth;
  const sub = eff.subscription;
  return json({
    user: { fullName: ctx.user.fullName, email: ctx.user.email, avatarUrl: ctx.user.avatarUrl, isAdmin: userCan(ctx.user, "platform:manage"), hasBusiness: true },
    businesses: ctx.memberships.map((m) => ({ id: m.businessId, name: m.businessName })),
    activeBusinessId: ctx.businessId,
    nav: BUSINESS_NAV.filter((n) => !n.permission || ctx.can(n.permission)),
    plan: { name: eff.plan.name, key: eff.plan.key, bookingsUsed: usage.bookingsPerMonth, bookingsLimit: limit },
    banner: sub && sub.status === "PAST_DUE" ? { kind: "past_due" as const, until: sub.currentPeriodEnd.toISOString() } : sub?.status === "TRIALING" ? { kind: "trial" as const, until: sub.currentPeriodEnd.toISOString() } : null,
    canSubscribe: ctx.can("subscription:manage"),
    timezone: ctx.timezone,
  });
}

export default function BusinessLayout() {
  const d = useLoaderData<typeof loader>();
  const pct = d.plan.bookingsLimit > 0 ? Math.min(100, Math.round((d.plan.bookingsUsed / d.plan.bookingsLimit) * 100)) : 0;
  return (
    <AppShell
      area="business" areaLabel="Dashboard Bisnis" nav={d.nav} user={d.user} businesses={d.businesses} activeBusinessId={d.activeBusinessId}
      sidebarFooter={
        <Link to="/business/subscription" className="block space-y-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs transition-colors hover:bg-primary/15">
          <span className="flex items-center gap-1.5 font-semibold text-primary"><Gem className="size-3.5" /> Paket {d.plan.name}</span>
          {d.plan.bookingsLimit > 0 ? <><Progress value={pct} tone={pct >= 90 ? "danger" : pct >= 70 ? "warning" : "default"} /><span className="text-muted-foreground">{d.plan.bookingsUsed}/{d.plan.bookingsLimit} booking bulan ini</span></> : <span className="text-muted-foreground">{d.plan.bookingsUsed} booking bulan ini</span>}
        </Link>
      }
    >
      {d.banner?.kind === "past_due" && <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"><AlertTriangle className="size-4 shrink-0" /><span>Pembayaran langganan tertunda. Fitur akan turun ke paket Gratis setelah masa tenggang. {d.canSubscribe && <Link to="/business/subscription" className="font-semibold underline">Perbarui sekarang</Link>}</span></div>}
      {d.banner?.kind === "trial" && <div className="mb-4 flex items-center gap-2 rounded-xl border border-info/30 bg-info/10 p-3 text-sm text-info"><Gem className="size-4 shrink-0" /><span>Masa percobaan paket {d.plan.name} berakhir {formatShortDate(d.banner.until, d.timezone)}. {d.canSubscribe && <Link to="/business/subscription" className="font-semibold underline">Lihat paket</Link>}</span></div>}
      <Outlet />
    </AppShell>
  );
}
