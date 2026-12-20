import type { ActionFunctionArgs } from "@remix-run/node";
import { getProviderByName } from "~/services/payment.server";
import { handleProviderNotification } from "~/modules/payments/payments.server";

/**
 * Webhook Midtrans. Keamanan: tanda tangan SHA-512 diverifikasi, nominal dicocokkan, status dikonfirmasi ulang
 * ke API Midtrans, dan setiap event diproses sekali (idempoten). Tanpa cookie/sesi → tanpa pemeriksaan origin.
 */
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const provider = getProviderByName("MIDTRANS");
  if (!provider) return new Response("Provider tidak tersedia", { status: 503 });
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return new Response("JSON tidak valid", { status: 400 });
  }
  try {
    const res = await handleProviderNotification(provider, payload);
    return new Response(res.body, { status: res.status });
  } catch (e) {
    console.error("[webhook:midtrans] gagal diproses", e);
    return new Response("Gagal diproses", { status: 500 }); // gateway akan mengirim ulang
  }
}
