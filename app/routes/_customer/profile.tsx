import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Laptop, LogOut, MailCheck, ShieldCheck, ShieldOff, Upload } from "lucide-react";
import { z } from "zod";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Input, Select } from "~/components/ui/input";
import { ActionForm, Field, QuickAction, SubmitButton } from "~/components/shared/form";
import { FormDialog } from "~/components/shared/form-dialog";
import { PageHeader } from "~/components/shared/page-header";
import { requireUser } from "~/lib/auth.server";
import { db } from "~/lib/db.server";
import { safeAction } from "~/lib/errors.server";
import { parseForm } from "~/lib/validation/form.server";
import { success, zId } from "~/lib/validation/common";
import { changePasswordSchema, profileSchema, totpDisableSchema, totpEnableSchema } from "~/modules/auth/auth.schema";
import { beginTotpSetup, changePassword, disableTotp, enableTotp, listSessions, revokeOtherSessions, revokeSession, sendVerificationEmail } from "~/modules/auth/auth.server";
import { updateProfile } from "~/modules/users/users.server";
import { qrPngBuffer } from "~/services/qr.server";
import { formatRelative } from "~/lib/utils/format";

export const meta: MetaFunction = () => [{ title: "Profil — Reservio" }];

const TIMEZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Singapore", "Asia/Kuala_Lumpur", "UTC"];

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const [row, sessions] = await Promise.all([db.user.findUnique({ where: { id: user.id }, select: { totpSecret: true, totpEnabledAt: true } }), listSessions(user.id)]);
  let setup: { secret: string; qr: string } | null = null;
  if (row?.totpSecret && !row.totpEnabledAt) {
    const uri = `otpauth://totp/Reservio:${encodeURIComponent(user.email)}?secret=${row.totpSecret}&issuer=Reservio&digits=6&period=30`;
    setup = { secret: row.totpSecret, qr: `data:image/png;base64,${(await qrPngBuffer(uri, 220)).toString("base64")}` };
  }
  return json({
    me: { fullName: user.fullName, email: user.email, phone: user.phone, avatarUrl: user.avatarUrl, timezone: user.timezone, emailVerified: user.emailVerified, twoFactorEnabled: user.twoFactorEnabled },
    setup,
    sessions: sessions.map((s) => ({ id: s.id, userAgent: s.userAgent, ip: s.ipAddress, lastUsedAt: s.lastUsedAt.toISOString(), current: s.id === user.sessionId })),
    timezones: TIMEZONES.includes(user.timezone) ? TIMEZONES : [user.timezone, ...TIMEZONES],
  });
}

const schema = z.discriminatedUnion("intent", [
  profileSchema.extend({ intent: z.literal("profile") }),
  changePasswordSchema.innerType().extend({ intent: z.literal("password") }),
  z.object({ intent: z.literal("resend-verification") }),
  z.object({ intent: z.literal("totp-begin") }),
  totpEnableSchema.extend({ intent: z.literal("totp-enable") }),
  totpDisableSchema.extend({ intent: z.literal("totp-disable") }),
  z.object({ intent: z.literal("revoke"), sessionId: zId }),
  z.object({ intent: z.literal("revoke-others") }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const parsed = await parseForm(request, schema);
  if (!parsed.ok) return json(parsed.error, { status: 400 });
  const d = parsed.data;
  return safeAction(async () => {
    switch (d.intent) {
      case "profile": await updateProfile(user.id, { fullName: d.fullName, phone: d.phone, timezone: d.timezone }); return success("Profil diperbarui.");
      case "password":
        if (d.password !== d.confirmPassword) return { ok: false as const, error: "Konfirmasi kata sandi tidak sama", fieldErrors: { confirmPassword: "Konfirmasi kata sandi tidak sama" } };
        await changePassword(user.id, user.sessionId, d.currentPassword, d.password); return success("Kata sandi diubah. Perangkat lain telah dikeluarkan.");
      case "resend-verification": await sendVerificationEmail(user.id); return success("Email verifikasi dikirim.");
      case "totp-begin": await beginTotpSetup(user.id); return success("Pindai kode QR di aplikasi autentikator.");
      case "totp-enable": await enableTotp(user.id, d.code); return success("2FA aktif.");
      case "totp-disable": await disableTotp(user.id, d.password); return success("2FA dinonaktifkan.");
      case "revoke": await revokeSession(user.id, d.sessionId); return success("Sesi dikeluarkan.");
      case "revoke-others": await revokeOtherSessions(user.id, user.sessionId); return success("Semua perangkat lain dikeluarkan.");
    }
  });
}

export default function Profile() {
  const { me, setup, sessions, timezones } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHeader title="Profil & Keamanan" description="Kelola data akun, kata sandi, dan perangkat Anda." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Data pribadi</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <ActionForm action="/api/resources/upload" encType="multipart/form-data" className="flex items-center gap-4" resetOnSuccess>
              <input type="hidden" name="kind" value="avatar" />
              <Avatar name={me.fullName} src={me.avatarUrl} className="size-16" />
              <div className="space-y-2"><Input type="file" name="file" accept="image/png,image/jpeg,image/webp" required aria-label="Unggah foto profil" /><SubmitButton size="sm" variant="outline"><Upload /> Unggah foto</SubmitButton><p className="text-xs text-muted-foreground">JPG/PNG/WebP, maks. 2 MB.</p></div>
            </ActionForm>
            <ActionForm className="space-y-4">
              <input type="hidden" name="intent" value="profile" />
              <Field label="Nama lengkap" name="fullName" required><Input defaultValue={me.fullName} required /></Field>
              <Field label="Email" name="email-ro" hint={me.emailVerified ? undefined : "Belum terverifikasi"}><Input value={me.email} readOnly disabled /></Field>
              <Field label="No. HP / WhatsApp" name="phone"><Input defaultValue={me.phone ?? ""} type="tel" /></Field>
              <Field label="Zona waktu" name="timezone"><Select defaultValue={me.timezone}>{timezones.map((t) => <option key={t}>{t}</option>)}</Select></Field>
              <SubmitButton>Simpan perubahan</SubmitButton>
            </ActionForm>
            {!me.emailVerified && <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm"><span className="flex items-center gap-2 text-warning"><MailCheck className="size-4" /> Email belum diverifikasi</span><QuickAction intent="resend-verification" variant="outline">Kirim ulang</QuickAction></div>}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Ubah kata sandi</CardTitle><CardDescription>Perangkat lain akan otomatis keluar.</CardDescription></CardHeader>
            <CardContent>
              <ActionForm className="space-y-4" resetOnSuccess>
                <input type="hidden" name="intent" value="password" />
                <Field label="Kata sandi saat ini" name="currentPassword"><Input type="password" autoComplete="current-password" required /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Kata sandi baru" name="password"><Input type="password" autoComplete="new-password" required /></Field>
                  <Field label="Ulangi" name="confirmPassword"><Input type="password" autoComplete="new-password" required /></Field>
                </div>
                <SubmitButton>Ubah kata sandi</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2">Autentikasi 2 langkah {me.twoFactorEnabled ? <Badge tone="success">Aktif</Badge> : <Badge tone="muted">Nonaktif</Badge>}</CardTitle><CardDescription>Lapisan keamanan tambahan memakai aplikasi autentikator (Google Authenticator, Authy, dsb.).</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              {me.twoFactorEnabled ? (
                <FormDialog trigger={<Button variant="outline"><ShieldOff /> Nonaktifkan 2FA</Button>} title="Nonaktifkan 2FA" description="Masukkan kata sandi untuk konfirmasi." intent="totp-disable" submitLabel="Nonaktifkan" destructive>
                  <Field label="Kata sandi" name="password"><Input type="password" autoComplete="current-password" required /></Field>
                </FormDialog>
              ) : setup ? (
                <div className="space-y-4">
                  <div className="flex flex-col items-center gap-3 sm:flex-row"><img src={setup.qr} alt="Kode QR 2FA" className="size-40 rounded-xl bg-white p-2" /><div className="space-y-1 text-sm"><p>1. Pindai QR di aplikasi autentikator.</p><p>2. Atau masukkan kunci manual:</p><code className="block break-all rounded bg-muted px-2 py-1 text-xs">{setup.secret}</code><p>3. Masukkan kode 6 digit di bawah.</p></div></div>
                  <ActionForm className="flex items-end gap-2" resetOnSuccess><input type="hidden" name="intent" value="totp-enable" /><Field label="Kode verifikasi" name="code" className="flex-1"><Input inputMode="numeric" maxLength={8} required placeholder="123456" /></Field><SubmitButton>Aktifkan</SubmitButton></ActionForm>
                </div>
              ) : (
                <QuickAction intent="totp-begin" variant="default" size="default"><ShieldCheck /> Siapkan 2FA</QuickAction>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between"><div><CardTitle>Perangkat & sesi aktif</CardTitle><CardDescription>Keluarkan perangkat yang tidak Anda kenali.</CardDescription></div>{sessions.length > 1 && <QuickAction intent="revoke-others" variant="outline" confirm="Keluarkan semua perangkat lain?"><LogOut /> Keluarkan perangkat lain</QuickAction>}</CardHeader>
          <CardContent className="divide-y divide-border">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center gap-3 py-3"><span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Laptop className="size-4" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{s.userAgent ?? "Perangkat tidak dikenal"} {s.current && <Badge tone="success" className="ml-1">Perangkat ini</Badge>}</p><p className="text-xs text-muted-foreground">{s.ip ?? "-"} · aktif {formatRelative(s.lastUsedAt)}</p></div>
                {!s.current && <QuickAction intent="revoke" fields={{ sessionId: s.id }} variant="ghost">Keluarkan</QuickAction>}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
