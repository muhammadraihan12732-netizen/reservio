import { json } from "@remix-run/node";
import { AuthError } from "~/modules/auth/auth.server";
import { BusinessError } from "~/modules/businesses/businesses.server";
import { BranchError } from "~/modules/branches/branches.server";
import { ServiceError } from "~/modules/services/services.server";
import { StaffError } from "~/modules/staff/staff.server";
import { ScheduleError } from "~/modules/schedules/schedules.server";
import { BookingError } from "~/modules/bookings/bookings.server";
import { PaymentError } from "~/modules/payments/payments.server";
import { RefundError } from "~/modules/payments/refunds.server";
import { ReviewError } from "~/modules/reviews/reviews.server";
import { PromotionError } from "~/modules/promotions/promotions.server";
import { CustomerError } from "~/modules/customers/customers.server";
import { PlanLimitError } from "~/modules/subscriptions/subscriptions.server";
import { AdminError } from "~/modules/admin/admin.server";
import { UploadError } from "~/services/storage.server";
import { fail, success, type ActionResult } from "~/lib/validation/common";

const USER_ERRORS = [
  AuthError, BusinessError, BranchError, ServiceError, StaffError, ScheduleError, BookingError, PaymentError,
  RefundError, ReviewError, PromotionError, CustomerError, PlanLimitError, AdminError, UploadError,
];

/** Error yang aman ditampilkan ke pengguna (pesan sudah dalam bahasa pengguna). */
export function isUserError(e: unknown): e is Error {
  return USER_ERRORS.some((C) => e instanceof C);
}

/**
 * Membungkus aksi route: error bisnis → pesan ramah; error tak terduga → pesan generik (detail hanya di log server).
 * Response (redirect/throw) diteruskan apa adanya.
 */
export async function safeAction(fn: () => Promise<ActionResult | Response | void>, okMessage?: string): Promise<Response> {
  try {
    const r = await fn();
    if (r instanceof Response) return r;
    const result = r ?? success(okMessage);
    return json(result, { status: result.ok ? 200 : 400 });
  } catch (e) {
    if (e instanceof Response) throw e;
    if (isUserError(e)) return json(fail(e.message, e instanceof AuthError && e.field ? { [e.field]: e.message } : undefined), { status: 400 });
    console.error("[action] error tak terduga", e);
    return json(fail("Terjadi kesalahan pada server. Silakan coba lagi."), { status: 500 });
  }
}
