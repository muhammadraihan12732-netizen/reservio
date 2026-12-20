import type { ActionFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, Link, useActionData, useNavigation } from "@remix-run/react";
import { MailCheck } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Field } from "~/components/shared/form";
import { clientIp } from "~/lib/rate-limit.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail } from "~/lib/validation/common";
import { forgotSchema } from "~/modules/auth/auth.schema";
import { AuthError, requestPasswordReset } from "~/modules/auth/auth.server";

export const meta: MetaFunction = () => [{ title: "Lupa kata sandi — Reservio" }];

export async function action({ request }: ActionFunctionArgs) {
  const parsed = await parseForm(request, forgotSchema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  try {
    await requestPasswordReset(parsed.data.email, clientIp(request));
  } catch (e) {
    if (e instanceof AuthError) return json(fail(e.message), { status: 429 });
    throw e;
  }
  // Respons selalu sama agar tidak membocorkan apakah email terdaftar.
  return json({ ok: true as const, message: "sent" });
}

export default function Forgot() {
  const data = useActionData<typeof action>();
  const nav = useNavigation();
  const errors = data && !data.ok ? data.fieldErrors ?? {} : {};
  const sent = data?.ok;
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">Lupa kata sandi?</h1>
        <p className="text-sm text-muted-foreground">Masukkan email Anda. Jika terdaftar, kami kirimkan tautan untuk mengatur ulang.</p>
      </div>
      {sent ? (
        <div role="status" className="flex flex-col items-center gap-3 rounded-2xl border border-success/30 bg-success/10 p-6 text-center">
          <MailCheck className="size-10 text-success" />
          <p className="font-semibold">Periksa email Anda</p>
          <p className="text-sm text-muted-foreground">Jika email terdaftar, tautan reset berlaku selama 1 jam.</p>
        </div>
      ) : (
        <Form method="post" className="space-y-4">
          {data && !data.ok && !Object.keys(errors).length && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{data.error}</p>}
          <Field label="Email" name="email" error={errors.email}><Input type="email" autoComplete="email" required autoFocus /></Field>
          <Button type="submit" size="lg" className="w-full" loading={nav.state !== "idle"}>Kirim tautan reset</Button>
        </Form>
      )}
      <p className="text-center text-sm"><Link to="/login" className="text-primary hover:underline">← Kembali ke halaman masuk</Link></p>
    </div>
  );
}
