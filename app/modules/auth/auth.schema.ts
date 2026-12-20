import { z } from "zod";
import { emptyToUndefined, zCheckbox, zEmail, zName, zOptionalPhone, zPassword } from "~/lib/validation/common";

export const registerSchema = z
  .object({
    fullName: zName,
    email: zEmail,
    phone: zOptionalPhone,
    password: zPassword,
    confirmPassword: z.string(),
    accountType: z.enum(["customer", "business"]).default("customer"),
    terms: zCheckbox.refine((v) => v === true, "Anda harus menyetujui syarat & ketentuan"),
    redirectTo: z.preprocess(emptyToUndefined, z.string().optional()),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi kata sandi tidak sama" });

export const loginSchema = z.object({
  email: zEmail,
  password: z.string().min(1, "Kata sandi wajib diisi").max(128),
  totp: z.preprocess(emptyToUndefined, z.string().optional()),
  redirectTo: z.preprocess(emptyToUndefined, z.string().optional()),
});

export const forgotSchema = z.object({ email: zEmail });

export const resetSchema = z
  .object({
    token: z.string().min(20),
    password: zPassword,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi kata sandi tidak sama" });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Wajib diisi"),
    password: zPassword,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi kata sandi tidak sama" });

export const acceptInviteSchema = z.object({
  token: z.string().min(20),
  fullName: z.preprocess(emptyToUndefined, zName.optional()),
  password: z.preprocess(emptyToUndefined, zPassword.optional()),
});

export const profileSchema = z.object({
  fullName: zName,
  phone: zOptionalPhone,
  timezone: z.string().min(3).max(60).default("Asia/Jakarta"),
});

export const totpEnableSchema = z.object({ code: z.string().min(6).max(8) });
export const totpDisableSchema = z.object({ password: z.string().min(1) });
