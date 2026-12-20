import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Store } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input, Select, Textarea } from "~/components/ui/input";
import { Field } from "~/components/shared/form";
import { Logo } from "~/components/shared/logo";
import { redirect } from "@remix-run/node";
import { requireUser, setActiveBusinessHeader } from "~/lib/auth.server";
import { parseForm } from "~/lib/validation/form.server";
import { fail } from "~/lib/validation/common";
import { createBusinessSchema } from "~/modules/businesses/businesses.schema";
import { BusinessError, createBusiness, listCategories } from "~/modules/businesses/businesses.server";
import { PlanLimitError } from "~/modules/subscriptions/subscriptions.server";

export const meta: MetaFunction = () => [{ title: "Daftarkan Bisnis — Reservio" }];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const categories = await listCategories();
  return json({ categories: categories.map((c) => ({ id: c.id, name: c.name })), hasBusiness: user.memberships.length > 0 });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const parsed = await parseForm(request, createBusinessSchema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  try {
    const b = await createBusiness(user.id, parsed.data, request);
    return redirect("/business", { headers: { "Set-Cookie": await setActiveBusinessHeader(b.id) } });
  } catch (e) {
    if (e instanceof BusinessError || e instanceof PlanLimitError) return json(fail(e.message), { status: 400 });
    throw e;
  }
}

export default function NewBusiness() {
  const { categories, hasBusiness } = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const nav = useNavigation();
  const errors = data && !data.ok ? data.fieldErrors ?? {} : {};
  return (
    <div className="bg-aurora min-h-screen px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <Logo />
        <Card className="space-y-6 p-6 sm:p-8">
          <div className="flex items-center gap-3"><span className="flex size-12 items-center justify-center rounded-2xl bg-primary/15 text-primary"><Store className="size-6" /></span><div><h1 className="text-2xl font-bold">Daftarkan bisnis Anda</h1><p className="text-sm text-muted-foreground">Cukup beberapa data dasar — sisanya bisa dilengkapi di dashboard.</p></div></div>
          {data && !data.ok && !Object.keys(errors).length && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{data.error}</p>}
          <Form method="post" className="space-y-4">
            <Field label="Nama bisnis" name="name" required error={errors.name}><Input required placeholder="Mis. Lumina Beauty Studio" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kategori" name="categoryId" error={errors.categoryId}><Select defaultValue=""><option value="">Pilih kategori</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
              <Field label="Zona waktu" name="timezone"><Select defaultValue="Asia/Jakarta"><option value="Asia/Jakarta">WIB (Jakarta)</option><option value="Asia/Makassar">WITA (Makassar)</option><option value="Asia/Jayapura">WIT (Jayapura)</option></Select></Field>
            </div>
            <Field label="Deskripsi singkat" name="description" error={errors.description}><Textarea rows={3} maxLength={1000} placeholder="Apa yang membuat bisnis Anda istimewa?" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="No. telepon" name="phone" error={errors.phone}><Input type="tel" /></Field>
              <Field label="Email bisnis" name="email" error={errors.email}><Input type="email" /></Field>
              <Field label="Kota" name="city" error={errors.city}><Input /></Field>
              <Field label="Alamat cabang utama" name="address" error={errors.address}><Input /></Field>
            </div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
              {hasBusiness ? <Link to="/business" className="inline-flex h-10 items-center justify-center rounded-lg border border-input px-4 text-sm font-medium hover:bg-accent">Batal</Link> : <Link to="/account" className="inline-flex h-10 items-center justify-center rounded-lg border border-input px-4 text-sm font-medium hover:bg-accent">Nanti saja</Link>}
              <Button type="submit" size="lg" loading={nav.state !== "idle"}>Buat bisnis</Button>
            </div>
          </Form>
        </Card>
      </div>
    </div>
  );
}
