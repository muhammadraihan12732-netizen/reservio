import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { BookingCalendar } from "~/components/calendar/booking-calendar";
import { Card } from "~/components/ui/card";
import { PageHeader } from "~/components/shared/page-header";
import { requireUser } from "~/lib/auth.server";

export const meta: MetaFunction = () => [{ title: "Kalender — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  return json({ timezone: user.timezone });
}

export default function CustomerCalendar() {
  const { timezone } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Kalender" description="Semua jadwal booking Anda dalam satu tampilan." />
      <Card className="p-4"><BookingCalendar scope="customer" timezone={timezone} /></Card>
    </>
  );
}
