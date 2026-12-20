import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { Clock, Globe, Mail, MapPin, Phone, Star, Users } from "lucide-react";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { EmptyState } from "~/components/shared/empty-state";
import { getPublicBusiness } from "~/modules/businesses/businesses.server";
import { DAY_NAMES, formatDuration, formatRupiah, formatShortDate } from "~/lib/utils/format";

export async function loader({ params }: LoaderFunctionArgs) {
  const data = await getPublicBusiness(params.slug ?? "");
  if (!data) throw new Response("Bisnis tidak ditemukan.", { status: 404 });
  const { business: b, reviews } = data;
  return json({
    business: {
      name: b.name, slug: b.slug, description: b.description, logoUrl: b.logoUrl, coverUrl: b.coverUrl, phone: b.phone, email: b.email, website: b.website,
      ratingAvg: b.ratingAvg, ratingCount: b.ratingCount, category: b.category?.name ?? null, policyText: b.settings?.policyText ?? null, timezone: b.timezone,
      cancellationWindowHours: b.settings?.cancellationWindowHours ?? 0,
    },
    branches: b.branches.map((br) => ({ id: br.id, name: br.name, address: [br.address, br.city].filter(Boolean).join(", "), phone: br.phone, isMain: br.isMain, hours: br.hours.map((h) => ({ day: h.dayOfWeek, closed: h.isClosed, open: h.openTime, close: h.closeTime })) })),
    categories: b.serviceCategories.map((c) => ({ id: c.id, name: c.name })),
    services: b.services.map((s) => ({ id: s.id, name: s.name, description: s.description, imageUrl: s.imageUrl, price: s.price, discountPrice: s.discountPrice, durationMin: s.durationMin, categoryId: s.categoryId, capacity: s.capacity, paymentMode: s.paymentMode })),
    reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, response: r.response, createdAt: r.createdAt.toISOString(), name: r.user.profile?.fullName ?? "Pelanggan", avatarUrl: r.user.profile?.avatarUrl ?? null })),
  });
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? `${data.business.name} — Booking Online` : "Booking" },
  { name: "description", content: data?.business.description?.slice(0, 150) ?? "Pesan layanan secara online." },
];

export default function BusinessPage() {
  const { business: b, branches, categories, services, reviews } = useLoaderData<typeof loader>();
  const groups = [
    ...categories.map((c) => ({ id: c.id, name: c.name, items: services.filter((s) => s.categoryId === c.id) })),
    { id: "none", name: "Layanan lainnya", items: services.filter((s) => !s.categoryId || !categories.some((c) => c.id === s.categoryId)) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="relative h-40 bg-gradient-to-br from-primary/40 via-fuchsia-500/20 to-background sm:h-56">
          {b.coverUrl && <img src={b.coverUrl} alt="" className="size-full object-cover" />}
        </div>
        <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-end">
          <div className="-mt-14 flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-background bg-card text-3xl font-bold text-primary shadow-xl sm:size-24">
            {b.logoUrl ? <img src={b.logoUrl} alt={`Logo ${b.name}`} className="size-full object-cover" /> : b.name[0]}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold tracking-tight">{b.name}</h1>{b.category && <Badge>{b.category}</Badge>}</div>
            {b.ratingCount > 0 && <p className="flex items-center gap-1 text-sm"><Star className="size-4 fill-warning text-warning" /><strong>{b.ratingAvg.toFixed(1)}</strong><span className="text-muted-foreground">({b.ratingCount} ulasan)</span></p>}
            {b.description && <p className="max-w-3xl text-sm text-muted-foreground">{b.description}</p>}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Tabs defaultValue="services">
          <TabsList><TabsTrigger value="services">Layanan ({services.length})</TabsTrigger><TabsTrigger value="reviews">Ulasan ({reviews.length})</TabsTrigger></TabsList>
          <TabsContent value="services" className="space-y-6">
            {groups.length === 0 ? <Card><EmptyState title="Belum ada layanan" description="Bisnis ini belum menambahkan layanan yang dapat dipesan." /></Card> : groups.map((g) => (
              <section key={g.id} className="space-y-3">
                <h2 className="text-lg font-semibold">{g.name}</h2>
                <div className="grid gap-3">
                  {g.items.map((s) => (
                    <Card key={s.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                      {s.imageUrl && <img src={s.imageUrl} alt="" loading="lazy" className="h-24 w-full rounded-xl object-cover sm:w-32" />}
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-semibold">{s.name}</p>
                        {s.description && <p className="line-clamp-2 text-sm text-muted-foreground">{s.description}</p>}
                        <p className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Clock className="size-3.5" />{formatDuration(s.durationMin)}</span>{s.capacity > 1 && <span className="flex items-center gap-1"><Users className="size-3.5" />Kelas grup</span>}{s.paymentMode !== "NONE" && <Badge tone="info">{s.paymentMode === "DEPOSIT" ? "Deposit" : "Bayar di muka"}</Badge>}</p>
                      </div>
                      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                        <div className="text-right">{s.discountPrice != null && <p className="text-xs text-muted-foreground line-through">{formatRupiah(s.price)}</p>}<p className="text-lg font-bold">{formatRupiah(s.discountPrice ?? s.price)}</p></div>
                        <Link to={`book/${s.id}`} className={buttonVariants({ size: "sm" })}>Pesan</Link>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ))}
          </TabsContent>
          <TabsContent value="reviews" className="space-y-3">
            {reviews.length === 0 ? <Card><EmptyState icon={Star} title="Belum ada ulasan" description="Jadilah yang pertama memberi ulasan setelah layanan selesai." /></Card> : reviews.map((r) => (
              <Card key={r.id} className="space-y-2 p-4">
                <div className="flex items-center gap-3"><Avatar name={r.name} src={r.avatarUrl} className="size-9" /><div><p className="text-sm font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">{formatShortDate(r.createdAt, b.timezone)}</p></div>
                  <span className="ml-auto flex" aria-label={`${r.rating} dari 5`}>{Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`size-4 ${i < r.rating ? "fill-warning text-warning" : "text-muted-foreground/40"}`} />)}</span></div>
                {r.comment && <p className="text-sm">{r.comment}</p>}
                {r.response && <p className="rounded-lg bg-primary/10 p-3 text-sm"><strong className="text-primary">Balasan bisnis:</strong> {r.response}</p>}
              </Card>
            ))}
          </TabsContent>
        </Tabs>

        <aside className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Informasi</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {b.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{b.phone}</p>}
              {b.email && <p className="flex items-center gap-2"><Mail className="size-4 text-muted-foreground" />{b.email}</p>}
              {b.website && /^https?:\/\//.test(b.website) && <p className="flex items-center gap-2"><Globe className="size-4 text-muted-foreground" /><a className="truncate text-primary hover:underline" href={b.website} target="_blank" rel="noopener noreferrer">{b.website}</a></p>}
              {b.cancellationWindowHours > 0 && <p className="text-xs text-muted-foreground">Pembatalan gratis hingga {b.cancellationWindowHours} jam sebelum jadwal.</p>}
            </CardContent>
          </Card>
          {branches.map((br) => (
            <Card key={br.id}>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><MapPin className="size-4 text-primary" />{br.name}{br.isMain && <Badge tone="muted">Utama</Badge>}</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {br.address && <p className="text-muted-foreground">{br.address}</p>}
                <table className="w-full text-xs"><tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => { const h = br.hours.find((x) => x.day === d); return <tr key={d}><td className="py-0.5 text-muted-foreground">{DAY_NAMES[d]}</td><td className="py-0.5 text-right">{!h || h.closed ? "Tutup" : `${h.open} – ${h.close}`}</td></tr>; })}
                </tbody></table>
              </CardContent>
            </Card>
          ))}
          {b.policyText && <Card><CardHeader><CardTitle className="text-base">Kebijakan</CardTitle></CardHeader><CardContent className="whitespace-pre-line text-sm text-muted-foreground">{b.policyText}</CardContent></Card>}
        </aside>
      </div>
    </div>
  );
}
