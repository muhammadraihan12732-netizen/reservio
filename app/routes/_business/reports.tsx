import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { CalendarCheck, FileDown, FileSpreadsheet, FileText, Sheet, Users, Wallet, Scissors, UserCog } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { PageHeader } from "~/components/shared/page-header";
import { RangeFilter } from "~/components/shared/range-filter";
import { requireBusiness } from "~/lib/auth.server";
import { parseRange } from "~/modules/analytics/analytics.server";
import { cn } from "~/lib/utils/cn";

export const meta: MetaFunction = () => [{ title: "Laporan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "report:export");
  const sp = new URL(request.url).searchParams;
  const range = parseRange({ from: sp.get("from"), to: sp.get("to"), preset: sp.get("preset") }, ctx.timezone);
  return json({ range: { fromDate: range.fromDate, toDate: range.toDate }, qs: new URLSearchParams({ from: range.fromDate, to: range.toDate }).toString() });
}

const REPORTS: { type: string; title: string; description: string; icon: LucideIcon }[] = [
  { type: "bookings", title: "Daftar booking", description: "Semua booking pada periode: pelanggan, layanan, staf, status, dan nominal.", icon: CalendarCheck },
  { type: "payments", title: "Transaksi pembayaran", description: "Pembayaran masuk beserta metode, status, dan referensi order.", icon: Wallet },
  { type: "revenue", title: "Pendapatan harian", description: "Pendapatan kotor, refund, dan bersih per hari.", icon: FileSpreadsheet },
  { type: "services", title: "Performa layanan", description: "Jumlah booking dan pendapatan per layanan.", icon: Scissors },
  { type: "staff", title: "Performa staf", description: "Booking, penyelesaian, no-show, dan pendapatan per staf.", icon: UserCog },
  { type: "customers", title: "Data pelanggan", description: "Pelanggan beserta total kunjungan dan pengeluaran.", icon: Users },
];

const FORMATS: { f: string; label: string; icon: LucideIcon }[] = [
  { f: "xlsx", label: "Excel", icon: Sheet },
  { f: "csv", label: "CSV", icon: FileText },
  { f: "pdf", label: "PDF", icon: FileDown },
];

export default function Reports() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Laporan & Ekspor" description="Unduh data bisnis Anda untuk pembukuan atau analisis lanjutan." actions={<RangeFilter fromDate={d.range.fromDate} toDate={d.range.toDate} />} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((r) => (
          <Card key={r.type} className="flex flex-col gap-4 p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"><r.icon className="size-5" /></span>
              <div><h3 className="font-semibold">{r.title}</h3><p className="mt-1 text-sm text-muted-foreground">{r.description}</p></div>
            </div>
            <div className="mt-auto flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <a key={f.f} href={`/api/resources/export?type=${r.type}&format=${f.f}&${d.qs}`} download className={cn(buttonVariants({ variant: "outline", size: "sm" }))}><f.icon /> {f.label}</a>
              ))}
            </div>
          </Card>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted-foreground">Periode: {d.range.fromDate} s/d {d.range.toDate} (zona waktu bisnis). Setiap unduhan tercatat dalam audit log.</p>
    </>
  );
}
