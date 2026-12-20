import type { ActionFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Mail } from "lucide-react";
import { z } from "zod";
import { ActionForm, Field, SubmitButton } from "~/components/shared/form";
import { Card } from "~/components/ui/card";
import { Input, Textarea } from "~/components/ui/input";
import { clientIp, rateLimit } from "~/lib/rate-limit.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail, success, zEmail, zName } from "~/lib/validation/common";
import { getPublicPlatformSettings } from "~/modules/admin/admin.server";
import { renderEmailLayout, sendEmail } from "~/services/email.server";
import { escapeHtml } from "~/lib/utils/html";

export const meta: MetaFunction = () => [{ title: "Hubungi Kami — Reservio" }];

const schema = z.object({ name: zName, email: zEmail, subject: z.string().trim().min(3, "Minimal 3 karakter").max(120), message: z.string().trim().min(10, "Minimal 10 karakter").max(3000), website: z.string().optional() });

export async function loader() {
  const s = await getPublicPlatformSettings();
  return json({ supportEmail: s.supportEmail });
}

export async function action({ request }: ActionFunctionArgs) {
  const parsed = await parseForm(request, schema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const d = parsed.data;
  if (d.website) return json(success("Pesan terkirim.")); // honeypot: bot mengisi kolom tersembunyi
  if (!rateLimit(`contact:${clientIp(request)}`, { limit: 5, windowMs: 3_600_000 }).ok) return json(fail("Terlalu banyak pesan. Coba lagi nanti."), { status: 429 });
  const settings = await getPublicPlatformSettings();
  if (!settings.supportEmail) return json(fail("Kanal kontak belum dikonfigurasi."), { status: 503 });
  const html = renderEmailLayout({ title: `Pesan kontak: ${d.subject}`, body: `<p><strong>${escapeHtml(d.name)}</strong> (${escapeHtml(d.email)})</p><p style="white-space:pre-wrap">${escapeHtml(d.message)}</p>` });
  const res = await sendEmail({ to: settings.supportEmail, subject: `[Kontak] ${d.subject}`, html, text: `${d.name} <${d.email}>\n\n${d.message}` });
  if (res.status === "FAILED") return json(fail("Pesan gagal dikirim. Silakan coba lagi."), { status: 502 });
  return json(success("Pesan terkirim. Kami akan membalas lewat email."));
}

export default function Contact() {
  const { supportEmail } = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Hubungi kami</h1>
        <p className="text-muted-foreground">Ada pertanyaan tentang Reservio, harga, atau kendala pemesanan? Tim kami siap membantu.</p>
        {supportEmail && <p className="flex items-center gap-2 text-sm"><span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary"><Mail className="size-4" /></span>{supportEmail}</p>}
      </div>
      <Card className="p-6">
        <ActionForm className="space-y-4" resetOnSuccess>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama" name="name" required><Input autoComplete="name" required /></Field>
            <Field label="Email" name="email" required><Input type="email" autoComplete="email" required /></Field>
          </div>
          <Field label="Subjek" name="subject" required><Input required /></Field>
          <Field label="Pesan" name="message" required><Textarea rows={6} required /></Field>
          <SubmitButton className="w-full">Kirim pesan</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
