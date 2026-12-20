import type { LoaderFunctionArgs } from "@remix-run/node";
import { requireUser } from "~/lib/auth.server";
import { zId } from "~/lib/validation/common";
import { getInvoiceForPdf } from "~/modules/payments/payments.server";
import { invoicePdf } from "~/services/document.server";

/** PDF invoice. Hak akses: pemilik booking (pelanggan) atau anggota bisnis dengan izin payment:read / subscription:manage. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const id = zId.safeParse(params.id);
  if (!id.success) throw new Response("Invoice tidak ditemukan", { status: 404 });

  let data = await getInvoiceForPdf(id.data, { userId: user.id });
  if (!data) {
    for (const m of user.memberships) {
      if (!m.permissions.includes("payment:read") && !m.permissions.includes("subscription:manage")) continue;
      data = await getInvoiceForPdf(id.data, { businessId: m.businessId });
      if (data) break;
    }
  }
  if (!data) throw new Response("Invoice tidak ditemukan", { status: 404 });
  const pdf = await invoicePdf(data);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${data.number}.pdf"`, "Cache-Control": "private, no-store" } });
}
