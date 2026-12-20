import { z } from "zod";
import { DATE_RE, TIME_RE } from "~/lib/utils/time";

export const zId = z.string().uuid("ID tidak valid");
export const zEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email tidak valid")
  .max(254);
export const zPassword = z
  .string()
  .min(10, "Kata sandi minimal 10 karakter")
  .max(128)
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Kata sandi harus mengandung huruf dan angka");
export const zName = z.string().trim().min(2, "Minimal 2 karakter").max(120);
export const zPhone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{8,20}$/, "Nomor telepon tidak valid");
export const zOptionalPhone = z.preprocess(emptyToUndefined, zPhone.optional());
export const zOptionalText = (max = 2000) => z.preprocess(emptyToUndefined, z.string().trim().max(max).optional());
export const zDate = z.string().regex(DATE_RE, "Format tanggal YYYY-MM-DD");
export const zTime = z.string().regex(TIME_RE, "Format jam HH:mm");
export const zRupiah = z.coerce.number().int("Harus bilangan bulat").min(0, "Tidak boleh negatif").max(2_000_000_000);
export const zPositiveInt = z.coerce.number().int().min(1);
export const zCheckbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
export const zIsoDateTime = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Tanggal/waktu tidak valid");

export function emptyToUndefined(v: unknown) {
  return typeof v === "string" && v.trim() === "" ? undefined : v;
}

/** Nilai berulang (checkbox/multi-select) → selalu array. */
export const zStringArray = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]),
  z.array(z.string()),
);
export const zUuidArray = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]),
  z.array(zId),
);

export const zPage = z.coerce.number().int().min(1).catch(1);

export type ActionOk = { ok: true; message?: string };
export type ActionFail = { ok: false; error: string; fieldErrors?: Record<string, string> };
export type ActionResult = ActionOk | ActionFail;

export function fail(error: string, fieldErrors?: Record<string, string>): ActionFail {
  return { ok: false, error, fieldErrors };
}
export function success(message?: string): ActionOk {
  return { ok: true, message };
}

export function zodFieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
