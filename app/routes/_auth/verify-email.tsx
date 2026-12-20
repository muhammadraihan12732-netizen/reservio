import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { verifyEmail } from "~/modules/auth/auth.server";

export const meta: MetaFunction = () => [{ title: "Verifikasi email — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (token.length < 20) return json({ ok: false });
  try {
    await verifyEmail(token);
    return json({ ok: true });
  } catch {
    return json({ ok: false });
  }
}

export default function VerifyEmail() {
  const { ok } = useLoaderData<typeof loader>();
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <span className={`flex size-16 items-center justify-center rounded-2xl ${ok ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}><Icon className="size-8" /></span>
      <h1 className="text-2xl font-bold">{ok ? "Email terverifikasi" : "Tautan tidak valid"}</h1>
      <p className="text-sm text-muted-foreground">{ok ? "Terima kasih! Akun Anda kini terverifikasi sepenuhnya." : "Tautan verifikasi sudah kedaluwarsa atau pernah dipakai. Minta tautan baru dari halaman profil."}</p>
      <Link to={ok ? "/account" : "/login"} className={buttonVariants()}>{ok ? "Ke dashboard" : "Masuk"}</Link>
    </div>
  );
}
