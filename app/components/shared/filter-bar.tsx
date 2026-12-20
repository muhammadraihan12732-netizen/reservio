import { Form, useSearchParams } from "@remix-run/react";
import { Search, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { Input, Select } from "~/components/ui/input";

/** Filter berbasis GET (URL jadi sumber kebenaran → bisa dibagikan & di-refresh). */
export function FilterBar({ placeholder = "Cari…", filters = [], children }: { placeholder?: string; filters?: { name: string; label: string; options: { value: string; label: string }[] }[]; children?: ReactNode }) {
  const [params] = useSearchParams();
  const hasFilter = [...params.keys()].some((k) => k !== "page");
  return (
    <Form method="get" className="flex flex-wrap items-center gap-2 border-b border-border p-4" role="search">
      <div className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input name="q" defaultValue={params.get("q") ?? ""} placeholder={placeholder} className="pl-9" aria-label="Cari" />
      </div>
      {filters.map((f) => (
        <div key={f.name} className="w-full sm:w-44">
          <Select name={f.name} defaultValue={params.get(f.name) ?? ""} aria-label={f.label} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
            <option value="">{f.label}</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </div>
      ))}
      {children}
      <Button type="submit" variant="secondary">Terapkan</Button>
      {hasFilter && (
        <Button asChild variant="ghost"><a href="?" aria-label="Reset filter"><X /> Reset</a></Button>
      )}
    </Form>
  );
}

// ─── upgrade v5: FilterBarAdvanced dengan sort + date range ───

type SortOption = { value: string; label: string };

/**
 * [EKSTENSI] FilterBarAdvanced — semua fitur FilterBar lama +
 * sortBy/sortDir selector + indikator jumlah filter aktif.
 */
export function FilterBarAdvanced({
  placeholder = "Cari… (tekan /)",
  filters = [],
  sortOptions = [],
  children,
}: {
  placeholder?: string;
  filters?: { name: string; label: string; options: { value: string; label: string }[] }[];
  sortOptions?: SortOption[];
  children?: ReactNode;
}) {
  const [params] = useSearchParams();
  const activeCount = [...params.keys()].filter((k) => k !== "page" && params.get(k)).length;

  return (
    <Form
      method="get"
      className="flex flex-wrap items-center gap-2 border-b border-border bg-background/50 p-4 backdrop-blur-sm"
      role="search"
    >
      {/* Search input */}
      <div className="relative min-w-[200px] flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          name="q"
          defaultValue={params.get("q") ?? ""}
          placeholder={placeholder}
          className="pl-9 transition-shadow focus:shadow-[0_0_0_2px_hsl(var(--ring)/0.3)]"
          aria-label="Cari"
        />
      </div>

      {/* Filter selects */}
      {filters.map((f) => (
        <div key={f.name} className="w-full sm:w-44">
          <Select
            name={f.name}
            defaultValue={params.get(f.name) ?? ""}
            aria-label={f.label}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
          >
            <option value="">{f.label}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
      ))}

      {/* Sort */}
      {sortOptions.length > 0 && (
        <div className="flex gap-1">
          <div className="w-40">
            <Select
              name="sortBy"
              defaultValue={params.get("sortBy") ?? ""}
              aria-label="Urut berdasarkan"
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
            >
              <option value="">Urut: Default</option>
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-32">
            <Select
              name="sortDir"
              defaultValue={params.get("sortDir") ?? "desc"}
              aria-label="Arah urutan"
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
            >
              <option value="desc">Terbaru</option>
              <option value="asc">Terlama</option>
            </Select>
          </div>
        </div>
      )}

      {children}

      <Button type="submit" variant="secondary" className="ripple-container">
        Terapkan
        {activeCount > 0 && (
          <span className="ml-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
            {activeCount}
          </span>
        )}
      </Button>

      {activeCount > 0 && (
        <Button asChild variant="ghost">
          <a href="?" aria-label="Reset semua filter">
            <X className="size-3.5" /> Reset
          </a>
        </Button>
      )}
    </Form>
  );
}
