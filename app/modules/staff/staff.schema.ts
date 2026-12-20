import { z } from "zod";
import { emptyToUndefined, zCheckbox, zEmail, zId, zOptionalText, zUuidArray } from "~/lib/validation/common";

const optionalId = z.preprocess(emptyToUndefined, zId.optional());

export const inviteSchema = z.object({
  email: zEmail,
  roleKey: z.enum(["BUSINESS_ADMIN", "MANAGER", "STAFF"]),
  title: zOptionalText(80),
  branchId: optionalId,
});

export const staffUpdateSchema = z.object({
  id: zId,
  title: zOptionalText(80),
  bio: zOptionalText(500),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Warna tidak valid").default("#8b5cf6"),
  branchId: optionalId,
  isActive: zCheckbox,
  roleKey: z.enum(["BUSINESS_ADMIN", "MANAGER", "STAFF"]).optional(),
  serviceIds: zUuidArray,
});

export const scheduleSchema = z.object({ staffId: zId, branchId: optionalId }).passthrough();

export const leaveSchema = z.object({
  staffId: zId,
  startsAt: z.string().min(10),
  endsAt: z.string().min(10),
  reason: zOptionalText(200),
});

export const blockSchema = z.object({
  type: z.enum(["BLOCK", "LEAVE"]),
  branchId: optionalId,
  staffId: optionalId,
  resourceId: optionalId,
  startsAt: z.string().min(10),
  endsAt: z.string().min(10),
  reason: zOptionalText(200),
});
