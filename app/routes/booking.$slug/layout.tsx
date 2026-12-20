import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, Outlet, useLoaderData } from "@remix-run/react";
import { ArrowLeft } from "lucide-react";
import { db } from "~/lib/db.server";

export async function loader({ params }: LoaderFunctionArgs) {
  const business = await db.business.findFirst({
    where: { slug: params.slug ?? "", status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true, slug: true, logoUrl: true },
  });
  if (!business) throw new Response("Bisnis tidak ditemukan atau tidak aktif.", { status: 404 });
  return json({ business });
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [{ title: data ? `${data.business.name} — Booking Online` : "Booking — Reservio" }];

export default function BookingLayout() {
  const { business } = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <Link to="/discover" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Semua bisnis</Link>
      <Outlet context={{ business }} />
    </div>
  );
}
