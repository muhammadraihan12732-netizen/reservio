import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, Link, useLoaderData, useNavigation, useSearchParams } from "@remix-run/react";
import { MapPin, Search, Star, Store } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input, Select } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { EmptyState } from "~/components/shared/empty-state";
import { Pagination } from "~/components/shared/pagination";
import { listCategories, searchBusinesses } from "~/modules/businesses/businesses.server";
import { formatRupiah } from "~/lib/utils/format";
import { zPage } from "~/lib/validation/common";

export const meta: MetaFunction = () => [{ title: "Temukan Bisnis — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const sp = new URL(request.url).searchParams;
  const [result, categories] = await Promise.all([
    searchBusinesses({ q: sp.get("q")?.slice(0, 80) || undefined, categoryId: sp.get("category") || undefined, city: sp.get("city")?.slice(0, 60) || undefined, sort: sp.get("sort") || undefined, page: zPage.parse(sp.get("page") ?? 1) }),
    listCategories(),
  ]);
  return json({ ...result, categories: categories.map((c) => ({ id: c.id, name: c.name })) });
}

export default function Discover() {
  const { items, pagination, categories } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const nav = useNavigation();
  const loading = nav.state === "loading" && nav.location.pathname === "/discover";
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 space-y-2"><h1 className="text-3xl font-bold tracking-tight">Temukan bisnis & layanan</h1><p className="text-muted-foreground">Pesan langsung secara online — pilih layanan, jam, dan staf favorit Anda.</p></div>
      <Form method="get" role="search" className="mb-8 grid gap-3 rounded-2xl border border-border bg-card/60 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input name="q" defaultValue={params.get("q") ?? ""} placeholder="Cari bisnis atau layanan…" className="pl-9" aria-label="Cari" /></div>
        <Select name="category" defaultValue={params.get("category") ?? ""} aria-label="Kategori"><option value="">Semua kategori</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Input name="city" defaultValue={params.get("city") ?? ""} placeholder="Kota" aria-label="Kota" />
        <Select name="sort" defaultValue={params.get("sort") ?? ""} aria-label="Urutkan"><option value="">Terpopuler</option><option value="rating">Rating tertinggi</option><option value="newest">Terbaru</option></Select>
        <Button type="submit"><Search /> Cari</Button>
      </Form>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
      ) : items.length === 0 ? (
        <Card><EmptyState icon={Store} title="Belum ada bisnis yang cocok" description="Coba ubah kata kunci atau hapus filter." action={<Link to="/discover" className="text-sm font-medium text-primary hover:underline">Reset pencarian</Link>} /></Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((b) => (
            <Link key={b.id} to={`/booking/${b.slug}`} prefetch="intent" className="group">
              <Card className="h-full overflow-hidden transition-all group-hover:-translate-y-1 group-hover:border-primary/50 group-hover:shadow-glow">
                <div className="relative h-36 bg-gradient-to-br from-primary/30 via-fuchsia-500/20 to-background">
                  {b.coverUrl && <img src={b.coverUrl} alt="" loading="lazy" className="size-full object-cover" />}
                  <div className="absolute -bottom-6 left-4 flex size-14 items-center justify-center overflow-hidden rounded-xl border-2 border-background bg-card text-lg font-bold text-primary shadow-lg">
                    {b.logoUrl ? <img src={b.logoUrl} alt="" className="size-full object-cover" /> : b.name[0]}
                  </div>
                </div>
                <div className="space-y-2 p-4 pt-9">
                  <div className="flex items-start justify-between gap-2"><h2 className="font-semibold leading-tight">{b.name}</h2>
                    {b.ratingCount > 0 && <span className="flex shrink-0 items-center gap-1 text-sm font-medium"><Star className="size-4 fill-warning text-warning" />{b.ratingAvg.toFixed(1)}<span className="text-xs font-normal text-muted-foreground">({b.ratingCount})</span></span>}
                  </div>
                  <p className="text-xs text-primary">{b.category?.name}</p>
                  {b.description && <p className="line-clamp-2 text-sm text-muted-foreground">{b.description}</p>}
                  <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><MapPin className="size-3.5" />{b.cities.join(", ") || "Online"}</span>
                    <span>Mulai <strong className="text-foreground">{formatRupiah(b.startingPrice)}</strong></span>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <div className="mt-6"><Pagination pagination={pagination} /></div>
    </div>
  );
}
