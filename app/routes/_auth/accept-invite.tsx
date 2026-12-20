import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { MailWarning, Users } from "lucide-react";
import { Button, buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Field } from "~/components/shared/form";
import { createUserSession, getUser, setActiveBusinessHeader } from "~/lib/auth.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail } from "~/lib/validation/common";
import { acceptInviteSchema } from "~/modules/auth/auth.schema";
import { acceptInvitation, AuthError, getInvitation } from "~/modules/auth/auth.server";
import { ROLE_LABEL } from "~/lib/constants/enums";

export const meta: MetaFunction = () => [{ title: "Terima undangan — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const inv = token.length >= 20 ? await getInvitation(token) : null;
  const user = await getUser(request);
  if (!inv) return json({ invalid: true as const });
  return json({
    invalid: false as const,
    token,
    business: inv.business.name,
    role: ROLE_LABEL[inv.role.key] ?? inv.role.name,
    email: inv.email,
    hasAccount: inv.hasAccount,
    loggedInEmail: user?.email ?? null,
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const parsed = await parseForm(request, acceptInviteSchema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const user = await getUser(request);
  try {
    const res = await acceptInvitation(parsed.data.token, { loggedInUserId: user?.id, fullName: parsed.data.fullName, password: parsed.data.password });
    const headers = new Headers();
    headers.append("Set-Cookie", await setActiveBusinessHeader(res.businessId));
    if (user) {
      return redirect("/business", { headers });
    }
    return createUserSession(request, res.userId, "/business", headers);
  } catch (e) {
    if (e instanceof AuthError) return json(fail(e.message, e.field ? { [e.field]: e.message } : undefined), { status: 400 });
    throw e;
  }
}

export default function AcceptInvite() {
  const d = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const nav = useNavigation();
  const errors = data && !data.ok ? data.fieldErrors ?? {} : {};
  if (d.invalid) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-destructive/15 text-destructive"><MailWarning className="size-8" /></span>
        <h1 className="text-2xl font-bold">Undangan tidak valid</h1>
        <p className="text-sm text-muted-foreground">Undangan ini sudah kedaluwarsa, dicabut, atau telah dipakai. Minta pemilik bisnis mengirim ulang.</p>
        <Link to="/" className={buttonVariants({ variant: "outline" })}>Ke beranda</Link>
      </div>
    );
  }
  const wrongAccount = d.loggedInEmail && d.loggedInEmail !== d.email;
  const needsLogin = d.hasAccount && !d.loggedInEmail;
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/15 text-primary"><Users className="size-6" /></span>
        <h1 className="text-3xl font-bold tracking-tight">Bergabung ke {d.business}</h1>
        <p className="text-sm text-muted-foreground">Anda diundang sebagai <strong>{d.role}</strong> dengan email <strong>{d.email}</strong>.</p>
      </div>
      {data && !data.ok && !Object.keys(errors).length && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{data.error}</p>}
      {wrongAccount ? (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">Anda masuk sebagai {d.loggedInEmail}. Keluar lalu masuk dengan {d.email} untuk menerima undangan.</p>
      ) : needsLogin ? (
        <Link to={`/login?redirectTo=${encodeURIComponent(`/accept-invite?token=${d.token}`)}`} className={buttonVariants({ size: "lg", className: "w-full" })}>Masuk untuk menerima</Link>
      ) : (
        <Form method="post" className="space-y-4">
          <input type="hidden" name="token" value={d.token} />
          {!d.loggedInEmail && (
            <>
              <Field label="Nama lengkap" name="fullName" error={errors.fullName}><Input required autoComplete="name" /></Field>
              <Field label="Buat kata sandi" name="password" error={errors.password} hint="Min. 8 karakter, huruf & angka."><Input type="password" required autoComplete="new-password" /></Field>
            </>
          )}
          <Button type="submit" size="lg" className="w-full" loading={nav.state !== "idle"}>Terima undangan</Button>
        </Form>
      )}
    </div>
  );
}
