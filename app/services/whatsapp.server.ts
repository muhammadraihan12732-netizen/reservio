import { env } from "~/lib/env.server";

/** WhatsApp Cloud API (opsional). Hanya aktif jika WHATSAPP_ENABLED=true dan kredensial diisi. */
export function whatsappAvailable(): boolean {
  return env.WHATSAPP_ENABLED && !!env.WHATSAPP_TOKEN && !!env.WHATSAPP_PHONE_NUMBER_ID;
}

export function normalizePhoneE164(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export async function sendWhatsApp(input: { to: string; body: string }): Promise<{ status: "SENT" | "SKIPPED" | "FAILED"; providerId?: string; error?: string }> {
  if (!whatsappAvailable()) return { status: "SKIPPED", error: "WhatsApp tidak diaktifkan" };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: normalizePhoneE164(input.to),
        type: "text",
        text: { body: input.body.slice(0, 1000) },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message: string } };
    if (!res.ok) return { status: "FAILED", error: data.error?.message ?? `HTTP ${res.status}` };
    return { status: "SENT", providerId: data.messages?.[0]?.id };
  } catch (e) {
    return { status: "FAILED", error: e instanceof Error ? e.message : "Gagal mengirim WhatsApp" };
  }
}
