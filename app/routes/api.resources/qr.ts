import type { LoaderFunctionArgs } from "@remix-run/node";
import { qrPngBuffer, verifyUrl } from "~/services/qr.server";

/** Gambar QR untuk tautan verifikasi booking. Token acak (tidak dapat ditebak); hanya PNG, tanpa data pribadi. */
export async function loader({ params }: LoaderFunctionArgs) {
  const token = params.token ?? "";
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new Response("Token tidak valid", { status: 400 });
  const png = await qrPngBuffer(verifyUrl(token), 360);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" } });
}
