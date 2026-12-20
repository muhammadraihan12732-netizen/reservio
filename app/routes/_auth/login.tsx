import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useActionData, useNavigation, useSearchParams } from "@remix-run/react";
import { KeyRound, LogIn } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Field } from "~/components/shared/form";
import { createUserSession, defaultAreaFor, getUser, safeRedirect } from "~/lib/auth.server";
import { clientIp } from "~/lib/rate-limit.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail } from "~/lib/validation/common";
import { loginSchema } from "~/modules/auth/auth.schema";
import { authenticate, AuthError } from "~/modules/auth/auth.server";
import { db } from "~/lib/db.server";

export const meta: MetaFunction = () => [{ title: "Masuk — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await getUser(request);
  if (user) {
    const to = new URL(request.url).searchParams.get("redirectTo");
    throw redirect(safeRedirect(to, defaultAreaFor(user)));
  }
  return json({});
}

export async function action({ request }: ActionFunctionArgs) {
  const parsed = await parseForm(request, loginSchema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  try {
    const res = await authenticate({ email: parsed.data.email, password: parsed.data.password, totp: parsed.data.totp }, clientIp(request));
    if ("needsTotp" in res) return json({ ...fail("Masukkan kode autentikasi 2 langkah Anda."), needsTotp: true as const }, { status: 200 });
    const user = await db.user.findUnique({ where: { id: res.userId }, include: { globalRole: true, memberships: { where: { isActive: true }, select: { id: true } } } });
    const fallback = user?.globalRole.key === "SUPER_ADMIN" ? "/admin" : (user?.memberships.length ?? 0) > 0 ? "/business" : "/account";
    return createUserSession(request, res.userId, safeRedirect(parsed.data.redirectTo, fallback));
  } catch (e) {
    if (e instanceof AuthError) return json({ ...fail(e.message, e.field ? { [e.field]: e.message } : undefined), needsTotp: e.field === "totp" }, { status: 400 });
    throw e;
  }
}

export default function Login() {
  const data = useActionData<typeof action>();
  const [params] = useSearchParams();
  const nav = useNavigation();
  const busy = nav.state !== "idle";
  const needsTotp = !!(data && "needsTotp" in data && data.needsTotp);
  const errors = data && !data.ok ? data.fieldErrors ?? {} : {};
  const message = data && !data.ok && !Object.keys(errors).length ? data.error : null;
  const redirectTo = params.get("redirectTo") ?? "";
  const registered = params.get("registered") === "1";

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">Selamat datang kembali</h1>
        <p className="text-sm text-muted-foreground">Masuk untuk mengelola atau memesan layanan.</p>
      </div>
      {registered && <p role="status" className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">Akun berhasil dibuat. Silakan masuk.</p>}
      {message && <p role="alert" className={needsTotp ? "rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info" : "rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"}>{message}</p>}
      <Form method="post" className="space-y-4">
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Field label="Email" name="email" error={errors.email}><Input type="email" autoComplete="email" required autoFocus placeholder="nama@email.com" /></Field>
        <Field label="Kata sandi" name="password" error={errors.password}><Input type="password" autoComplete="current-password" required placeholder="••••••••" /></Field>
        {needsTotp && <Field label="Kode 2FA" name="totp" error={errors.totp} hint="Dari aplikasi autentikator (6 digit)."><Input inputMode="numeric" autoComplete="one-time-code" maxLength={8} autoFocus placeholder="123456" /></Field>}
        <div className="flex justify-end text-sm"><Link to="/forgot-password" className="text-primary hover:underline">Lupa kata sandi?</Link></div>
        <Button type="submit" className="w-full" size="lg" loading={busy}>{needsTotp ? <KeyRound /> : <LogIn />} {needsTotp ? "Verifikasi & masuk" : "Masuk"}</Button>
      </Form>
      <p className="text-center text-sm text-muted-foreground">Belum punya akun? <Link to={`/register${redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : ""}`} className="font-medium text-primary hover:underline">Daftar gratis</Link></p>
    </div>
  );
}
