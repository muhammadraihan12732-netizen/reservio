import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox, Input, Textarea } from "~/components/ui/input";
import { ActionForm, Field, SubmitButton } from "~/components/shared/form";
import { PageHeader } from "~/components/shared/page-header";
import { requireSuperAdmin } from "~/lib/auth.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zCheckbox } from "~/lib/validation/common";
import { getPlatformSettings, savePlatformSettings } from "~/modules/admin/admin.server";

export const meta: MetaFunction = () => [{ title: "Konfigurasi — Super Admin" }];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSuperAdmin(request);
  const s = await getPlatformSettings();
  return json({
    appName: String(s.appName ?? ""), supportEmail: String(s.supportEmail ?? ""), maintenanceMessage: String(s.maintenanceMessage ?? ""),
    maintenanceMode: s.maintenanceMode === true, allowBusinessRegistration: s.allowBusinessRegistration !== false, allowCustomerRegistration: s.allowCustomerRegistration !== false,
  });
}

const schema = z.object({
  appName: z.string().trim().min(2, "Nama aplikasi terlalu pendek").max(40),
  supportEmail: z.string().trim().email("Email tidak valid").max(120),
  maintenanceMessage: z.string().trim().max(300),
  maintenanceMode: zCheckbox, allowBusinessRegistration: zCheckbox, allowCustomerRegistration: zCheckbox,
});

export async function action({ request }: ActionFunctionArgs) {
  const admin = await requireSuperAdmin(request);
  const p = await parseForm(request, schema);
  if (!p.ok) return p.error;
  return safeAction(async () => {
    await savePlatformSettings(admin.id, p.data);
    return success("Konfigurasi platform disimpan.");
  });
}

export default function AdminSettings() {
  const d = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Konfigurasi Platform" description="Pengaturan global yang berlaku untuk semua bisnis." />
      <ActionForm className="max-w-3xl space-y-6">
        <Card>
          <CardHeader><CardTitle>Umum</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama aplikasi" name="appName" required><Input defaultValue={d.appName} required maxLength={40} /></Field>
            <Field label="Email dukungan" name="supportEmail" required hint="Tujuan pesan dari formulir kontak."><Input type="email" defaultValue={d.supportEmail} required /></Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Pendaftaran</CardTitle><CardDescription>Matikan sementara pendaftaran baru bila diperlukan.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <label className="flex items-center gap-2 text-sm"><Checkbox name="allowCustomerRegistration" defaultChecked={d.allowCustomerRegistration} /> Izinkan pendaftaran pelanggan</label>
            <label className="flex items-center gap-2 text-sm"><Checkbox name="allowBusinessRegistration" defaultChecked={d.allowBusinessRegistration} /> Izinkan pendaftaran bisnis</label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Mode pemeliharaan</CardTitle><CardDescription>Saat aktif, pengunjung melihat pesan di bawah. Super Admin tetap dapat masuk.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm font-medium"><Checkbox name="maintenanceMode" defaultChecked={d.maintenanceMode} /> Aktifkan mode pemeliharaan</label>
            <Field label="Pesan" name="maintenanceMessage"><Textarea rows={3} maxLength={300} defaultValue={d.maintenanceMessage} /></Field>
          </CardContent>
        </Card>
        <div className="flex justify-end"><SubmitButton>Simpan konfigurasi</SubmitButton></div>
      </ActionForm>
    </>
  );
}
