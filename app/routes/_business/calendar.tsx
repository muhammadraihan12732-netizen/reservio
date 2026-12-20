import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSearchParams } from "@remix-run/react";
import { BookingCalendar } from "~/components/calendar/booking-calendar";
import { Card } from "~/components/ui/card";
import { Select } from "~/components/ui/input";
import { PageHeader } from "~/components/shared/page-header";
import { requireBusiness } from "~/lib/auth.server";
import { listBranches } from "~/modules/branches/branches.server";
import { listStaff } from "~/modules/staff/staff.server";

export const meta: MetaFunction = () => [{ title: "Kalender — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "schedule:read");
  const manager = ctx.can("booking:manage");
  const [branches, staff] = await Promise.all([listBranches(ctx.businessId), manager ? listStaff(ctx.businessId) : Promise.resolve([])]);
  return json({ timezone: ctx.timezone, manager, branches: branches.map((b) => ({ id: b.id, name: b.name })), staff: staff.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.user.profile?.fullName ?? s.user.email })) });
}

export default function BusinessCalendar() {
  const { timezone, branches, staff, manager } = useLoaderData<typeof loader>();
  const [params, setParams] = useSearchParams();
  const set = (k: string, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  return (
    <>
      <PageHeader title="Kalender" description={manager ? "Booking, cuti, dan blok waktu seluruh staf." : "Jadwal Anda."}
        actions={manager && <>
          {branches.length > 1 && <div className="w-44"><Select aria-label="Filter cabang" value={params.get("branch") ?? ""} onChange={(e) => set("branch", e.target.value)}><option value="">Semua cabang</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></div>}
          <div className="w-44"><Select aria-label="Filter staf" value={params.get("staff") ?? ""} onChange={(e) => set("staff", e.target.value)}><option value="">Semua staf</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
        </>} />
      <Card className="p-4"><BookingCalendar scope="business" branchId={params.get("branch") ?? undefined} staffId={params.get("staff") ?? undefined} timezone={timezone} /></Card>
    </>
  );
}
