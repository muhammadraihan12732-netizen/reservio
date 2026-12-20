import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useActionData, useNavigation, useSearchParams } from "@remix-run/react";
import { Store, UserRound } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox, Input } from "~/components/ui/input";
import { Field } from "~/components/shared/form";
import { createUserSession, defaultAreaFor, getUser, safeRedirect } from "~/lib/auth.server";
import { clientIp } from "~/lib/rate-limit.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail } from "~/lib/validation/common";
import { registerSchema } from "~/modules/auth/auth.schema";
import { AuthError, registerUser } from "~/modules/auth/auth.server";
import { cn } from "~/lib/utils/cn";

export const meta: MetaFunction = () => [{ title: "Daftar — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await getUser(request);
  if (user) throw redirect(defaultAreaFor(user));
  return json({});
}

export async function action({ request }: ActionFunctionArgs) {
  const parsed = await parseForm(request, registerSchema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const { fullName, email, phone, password, accountType, redirectTo } = parsed.data;
  try {
    const user = await registerUser({ fullName, email, phone, password }, clientIp(request));
    const dest = accountType === "business" ? "/business/new" : safeRedirect(redirectTo, "/account");
    return createUserSession(request, user.id, dest);
  } catch (e) {
    if (e instanceof AuthError) return json(fail(e.message, e.field ? { [e.field]: e.message } : undefined), { status: 400 });
    throw e;
  }
}

export default function Register() {
  const data = useActionData<typeof action>();
  const [params] = useSearchParams();
  const nav = useNavigation();
  const [type, setType] = useState<"customer" | "business">(params.get("type") === "business" ? "business" : "customer");
  const errors = data && !data.ok ? data.fieldErrors ?? {} : {};
  const message = data && !data.ok && !Object.keys(errors).length ? data.error : null;

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">Buat akun Reservio</h1>
        <p className="text-sm text-muted-foreground">Gratis. Tanpa kartu kredit.</p>
      </div>
      {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}
      <Form method="post" className="space-y-4">
        <input type="hidden" name="redirectTo" value={params.get("redirectTo") ?? ""} />
        <input type="hidden" name="accountType" value={type} />
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Jenis akun">
          {([["customer", "Pelanggan", "Pesan layanan", UserRound], ["business", "Pemilik bisnis", "Kelola reservasi", Store]] as const).map(([v, t, d, Icon]) => (
            <button key={v} type="button" role="radio" aria-checked={type === v} onClick={() => setType(v)} className={cn("flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors", type === v ? "border-primary bg-primary/10" : "border-border hover:bg-accent/40")}>
              <Icon className={cn("size-5", type === v ? "text-primary" : "text-muted-foreground")} />
              <span className="text-sm font-semibold">{t}</span>
              <span className="text-xs text-muted-foreground">{d}</span>
            </button>
          ))}
        </div>
        <Field label="Nama lengkap" name="fullName" required error={errors.fullName}><Input autoComplete="name" required placeholder="Nama Anda" /></Field>
        <Field label="Email" name="email" required error={errors.email}><Input type="email" autoComplete="email" required placeholder="nama@email.com" /></Field>
        <Field label="No. WhatsApp / HP" name="phone" error={errors.phone} hint="Opsional, untuk pengingat booking."><Input type="tel" autoComplete="tel" placeholder="08123456789" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kata sandi" name="password" required error={errors.password} hint="Min. 8 karakter, huruf & angka."><Input type="password" autoComplete="new-password" required /></Field>
          <Field label="Ulangi kata sandi" name="confirmPassword" required error={errors.confirmPassword}><Input type="password" autoComplete="new-password" required /></Field>
        </div>
        <div className="space-y-1">
          <label className="flex items-start gap-2 text-sm"><Checkbox name="terms" required className="mt-0.5" /> <span>Saya menyetujui <Link to="/legal/terms" className="text-primary underline" target="_blank">Syarat & Ketentuan</Link> dan <Link to="/legal/privacy" className="text-primary underline" target="_blank">Kebijakan Privasi</Link>.</span></label>
          {errors.terms && <p role="alert" className="text-xs font-medium text-destructive">{errors.terms}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={nav.state !== "idle"}>Buat akun</Button>
      </Form>
      <p className="text-center text-sm text-muted-foreground">Sudah punya akun? <Link to="/login" className="font-medium text-primary hover:underline">Masuk</Link></p>
    </div>
  );
}
