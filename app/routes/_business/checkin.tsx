import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CheckCircle2, ScanLine } from "lucide-react";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { EmptyState } from "~/components/shared/empty-state";
import { ActionForm, Field, SubmitButton, QuickAction } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { StatusBadge } from "~/components/shared/status-badge";
import { requireBusiness } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId } from "~/lib/validation/common";
import { checkInBooking, listTodayForCheckin } from "~/modules/bookings/bookings.server";
import { formatTimeRange } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Check-in — Reservio" }];

const NO_STAFF = "00000000-0000-0000-0000-000000000000";

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireBusiness(request, "booking:checkin");
  const onlyOwn = !ctx.can("booking:manage");
  const rows = await listTodayForCheckin(ctx.businessId, ctx.timezone, onlyOwn ? ctx.staffProfileId ?? NO_STAFF : null);
  return json({
    timezone: ctx.timezone,
    items: rows.map((b) => ({ id: b.id, reference: b.reference, status: b.status, range: formatTimeRange(b.startsAt, b.endsAt, ctx.timezone), partySize: b.partySize, customer: b.customer.name, services: b.items.map((i) => i.name).join(", "), staff: b.staff?.user.profile?.fullName ?? null })),
  });
}

const schema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("code"), code: z.string().trim().min(4, "Masukkan kode booking atau hasil scan QR").max(120) }),
  z.object({ intent: z.literal("id"), id: zId }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const ctx = await requireBusiness(request, "booking:checkin");
  const p = await parseForm(request, schema);
  if (!p.ok) return json(p.error, { status: 400 });
  const ops = { businessId: ctx.businessId, actorId: ctx.user.id, staffProfileId: ctx.staffProfileId, canManage: ctx.can("booking:manage") };
  return safeAction(async () => {
    // Kode dapat berupa referensi (RSV-XXXX) atau token QR / URL verifikasi yang berisi token.
    const ref = p.data.intent === "id" ? { id: p.data.id } : { code: extractCode(p.data.code) };
    await checkInBooking(ops, ref);
    return success("Check-in berhasil.");
  });
}

function extractCode(input: string) {
  try {
    const u = new URL(input);
    const last = u.pathname.split("/").filter(Boolean).pop();
    return last ?? input;
  } catch {
    return input;
  }
}

export default function CheckIn() {
  const { items } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Check-in Pelanggan" description="Masukkan kode booking, tempel isi QR, atau pilih dari daftar hari ini." />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><ScanLine className="size-5 text-primary" /> Kode / QR</CardTitle></CardHeader>
          <CardContent>
            <ActionForm className="space-y-4" resetOnSuccess>
              <input type="hidden" name="intent" value="code" />
              <Field label="Kode booking" name="code" hint="Contoh: RSV-AB12CD34, atau gunakan pemindai QR USB lalu fokus ke kolom ini."><Input autoFocus autoComplete="off" required placeholder="Scan atau ketik kode…" className="font-mono" /></Field>
              <SubmitButton className="w-full"><CheckCircle2 /> Check-in</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Jadwal hari ini</CardTitle></CardHeader>
          {items.length === 0 ? <EmptyState title="Tidak ada booking aktif hari ini" description="Booking yang dikonfirmasi untuk hari ini akan muncul di sini." /> : (
            <ul className="divide-y divide-border">
              {items.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium"><Link to={`/business/bookings/${b.id}`} className="hover:text-primary">{b.customer}</Link> <span className="font-mono text-xs text-muted-foreground">{b.reference}</span></p>
                    <p className="truncate text-sm text-muted-foreground">{b.range} · {b.services}{b.partySize > 1 ? ` · ${b.partySize} orang` : ""}{b.staff ? ` · ${b.staff}` : ""}</p>
                  </div>
                  <StatusBadge kind="booking" value={b.status} />
                  {b.status === "CONFIRMED" && <QuickAction intent="id" fields={{ id: b.id }} variant="default">Check-in</QuickAction>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
