import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Button, buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Field } from "~/components/shared/form";
import { parseForm } from "~/lib/validation/form.server";
import { fail } from "~/lib/validation/common";
import { redirectWithFlash } from "~/lib/flash.server";
import { resetSchema } from "~/modules/auth/auth.schema";
import { AuthError, resetPassword, validateResetToken } from "~/modules/auth/auth.server";

export const meta: MetaFunction = () => [{ title: "Atur ulang kata sandi — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const valid = token.length >= 20 && (await validateResetToken(token));
  return json({ token, valid });
}

export async function action({ request }: ActionFunctionArgs) {
  const parsed = await parseForm(request, resetSchema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  try {
    await resetPassword(parsed.data.token, parsed.data.password);
  } catch (e) {
    if (e instanceof AuthError) return json(fail(e.message), { status: 400 });
    throw e;
  }
  return redirectWithFlash("/login", { type: "success", message: "Kata sandi diperbarui. Silakan masuk dengan kata sandi baru." });
}

export default function Reset() {
  const { token, valid } = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const nav = useNavigation();
  const errors = data && !data.ok ? data.fieldErrors ?? {} : {};
  if (!valid) {
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-2xl font-bold">Tautan tidak valid</h1>
        <p className="text-sm text-muted-foreground">Tautan reset sudah kedaluwarsa atau pernah dipakai.</p>
        <Link to="/forgot-password" className={buttonVariants()}>Minta tautan baru</Link>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">Atur kata sandi baru</h1>
        <p className="text-sm text-muted-foreground">Anda akan keluar dari semua perangkat setelah ini.</p>
      </div>
      {data && !data.ok && !Object.keys(errors).length && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{data.error}</p>}
      <Form method="post" className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field label="Kata sandi baru" name="password" error={errors.password} hint="Min. 8 karakter, huruf & angka."><Input type="password" autoComplete="new-password" required autoFocus /></Field>
        <Field label="Ulangi kata sandi" name="confirmPassword" error={errors.confirmPassword}><Input type="password" autoComplete="new-password" required /></Field>
        <Button type="submit" size="lg" className="w-full" loading={nav.state !== "idle"}>Simpan kata sandi</Button>
      </Form>
    </div>
  );
}
