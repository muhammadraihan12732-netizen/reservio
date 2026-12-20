import { Resend } from "resend";
import { env } from "~/lib/env.server";
import { escapeHtml } from "~/lib/utils/html";

export type EmailResult = { status: "SENT" | "SKIPPED" | "FAILED"; providerId?: string; error?: string };

let client: Resend | null = null;
function getClient() {
  if (!env.RESEND_API_KEY) return null;
  client ??= new Resend(env.RESEND_API_KEY);
  return client;
}

export async function sendEmail(input: { to: string; subject: string; html: string; text?: string }): Promise<EmailResult> {
  const resend = getClient();
  if (!resend) {
    if (env.isDev) console.info(`[email:skipped] to=${input.to} subject="${input.subject}"`);
    return { status: "SKIPPED", error: "RESEND_API_KEY belum dikonfigurasi" };
  }
  try {
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    if (error) return { status: "FAILED", error: error.message };
    return { status: "SENT", providerId: data?.id };
  } catch (e) {
    return { status: "FAILED", error: e instanceof Error ? e.message : "Gagal mengirim email" };
  }
}

/** Layout email bertema ungu gelap. Semua konten dinamis di-escape. */
export function renderEmailLayout(opts: { title: string; body: string; ctaLabel?: string; ctaUrl?: string }): string {
  const paragraphs = opts.body
    .split("\n")
    .filter(Boolean)
    .map((l) => `<p style="margin:0 0 12px;line-height:1.6;color:#d4cdea">${escapeHtml(l)}</p>`)
    .join("");
  const cta =
    opts.ctaLabel && opts.ctaUrl
      ? `<p style="margin:24px 0 0"><a href="${escapeHtml(opts.ctaUrl)}" style="background:linear-gradient(90deg,#8b5cf6,#d946ef);color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">${escapeHtml(opts.ctaLabel)}</a></p>`
      : "";
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#0b0614;font-family:Inter,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#150d24;border:1px solid #2a1d44;border-radius:16px;padding:32px">
<tr><td>
<div style="font-weight:700;font-size:20px;color:#a78bfa;margin-bottom:20px">Reservio</div>
<h1 style="margin:0 0 16px;font-size:20px;color:#fff">${escapeHtml(opts.title)}</h1>
${paragraphs}${cta}
<p style="margin:28px 0 0;font-size:12px;color:#7c6f9b">Email ini dikirim otomatis oleh Reservio. Jika Anda tidak merasa melakukan tindakan ini, abaikan email ini.</p>
</td></tr></table></td></tr></table></body></html>`;
}
