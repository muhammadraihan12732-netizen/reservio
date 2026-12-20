import { Form, useSearchParams } from "@remix-run/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils/cn";

const PRESETS = [
  { value: "7d", label: "7 hari" },
  { value: "30d", label: "30 hari" },
  { value: "90d", label: "90 hari" },
  { value: "365d", label: "1 tahun" },
];

/** Pemilih rentang tanggal berbasis URL (?preset= atau ?from=&to=). */
export function RangeFilter({ fromDate, toDate }: { fromDate: string; toDate: string }) {
  const [params] = useSearchParams();
  const custom = params.has("from") && params.has("to");
  const preset = custom ? null : params.get("preset") ?? "30d";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-xl border border-border bg-card p-1" role="group" aria-label="Rentang cepat">
        {PRESETS.map((p) => (
          <a key={p.value} href={`?preset=${p.value}`} aria-current={preset === p.value ? "true" : undefined}
            className={cn("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors", preset === p.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {p.label}
          </a>
        ))}
      </div>
      <Form method="get" className="flex flex-wrap items-center gap-2">
        <Input type="date" name="from" defaultValue={fromDate} aria-label="Dari tanggal" className="w-40" required />
        <span className="text-sm text-muted-foreground">s/d</span>
        <Input type="date" name="to" defaultValue={toDate} aria-label="Sampai tanggal" className="w-40" required />
        <Button type="submit" variant="secondary">Terapkan</Button>
      </Form>
    </div>
  );
}
