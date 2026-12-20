/**
 * Aturan bisnis MURNI (tanpa database) untuk booking: harga, kupon, deposit, refund, transisi status.
 * Semua uang dalam Rupiah utuh (integer).
 */
export type BookingStatus = "PENDING" | "CONFIRMED" | "CHECKED_IN" | "COMPLETED" | "CANCELLED" | "EXPIRED" | "NO_SHOW";

export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED", "EXPIRED"],
  CONFIRMED: ["CHECKED_IN", "COMPLETED", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
  NO_SHOW: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isActiveStatus(s: BookingStatus): boolean {
  return s === "PENDING" || s === "CONFIRMED" || s === "CHECKED_IN";
}

// ───────────────────────── Harga ─────────────────────────

export type PricedService = {
  price: number;
  discountPrice: number | null;
  paymentMode: "NONE" | "DEPOSIT" | "FULL";
  depositType: "FIXED" | "PERCENT";
  depositValue: number;
};

export type CouponRule = {
  type: "PERCENT" | "FIXED";
  value: number;
  maxDiscount: number | null;
  minAmount: number;
};

export function unitPrice(s: Pick<PricedService, "price" | "discountPrice">): number {
  return s.discountPrice !== null && s.discountPrice < s.price ? s.discountPrice : s.price;
}

export function couponDiscount(coupon: CouponRule, subtotal: number): number {
  if (subtotal < coupon.minAmount) return 0;
  let d = coupon.type === "PERCENT" ? Math.floor((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.type === "PERCENT" && coupon.maxDiscount !== null) d = Math.min(d, coupon.maxDiscount);
  return Math.max(0, Math.min(d, subtotal));
}

export type Quote = {
  unitPrice: number;
  quantity: number;
  subtotal: number;
  discount: number;
  total: number;
  requiredNow: number;
  balanceDue: number;
  paymentMode: "NONE" | "DEPOSIT" | "FULL";
};

export function quote(service: PricedService, quantity: number, coupon?: CouponRule | null): Quote {
  const up = unitPrice(service);
  const subtotal = up * quantity;
  const discount = coupon ? couponDiscount(coupon, subtotal) : 0;
  const total = Math.max(0, subtotal - discount);

  let requiredNow = 0;
  let mode = service.paymentMode;
  if (total === 0) mode = "NONE";
  if (mode === "FULL") requiredNow = total;
  else if (mode === "DEPOSIT") {
    requiredNow =
      service.depositType === "PERCENT" ? Math.ceil((total * Math.min(100, service.depositValue)) / 100) : Math.min(total, service.depositValue);
    if (requiredNow >= total) {
      requiredNow = total;
      mode = "FULL";
    }
    if (requiredNow <= 0) mode = "NONE";
  }
  return { unitPrice: up, quantity, subtotal, discount, total, requiredNow, balanceDue: total - requiredNow, paymentMode: mode };
}

// ───────────────────────── Refund ─────────────────────────

export type RefundTier = { hoursBefore: number; percent: number };

/** Persentase refund berdasarkan sisa jam menuju booking. Tier diurutkan menurun berdasarkan hoursBefore. */
export function refundPercentFor(tiers: RefundTier[], hoursUntilStart: number): number {
  const sorted = [...tiers].sort((a, b) => b.hoursBefore - a.hoursBefore);
  for (const t of sorted) if (hoursUntilStart >= t.hoursBefore) return t.percent;
  return 0;
}

export function refundAmount(netPaid: number, percent: number): number {
  return Math.max(0, Math.floor((netPaid * Math.min(100, Math.max(0, percent))) / 100));
}

export type PaymentStatusValue = "NOT_REQUIRED" | "UNPAID" | "PARTIALLY_PAID" | "PAID" | "PARTIALLY_REFUNDED" | "REFUNDED";

export function derivePaymentStatus(b: { totalAmount: number; requiredPayment: number; paidAmount: number; refundedAmount: number }): PaymentStatusValue {
  if (b.refundedAmount > 0 && b.refundedAmount >= b.paidAmount && b.paidAmount > 0) return "REFUNDED";
  if (b.refundedAmount > 0) return "PARTIALLY_REFUNDED";
  if (b.totalAmount === 0 || (b.requiredPayment === 0 && b.paidAmount === 0)) return b.totalAmount === 0 ? "NOT_REQUIRED" : "UNPAID";
  if (b.paidAmount >= b.totalAmount) return "PAID";
  if (b.paidAmount > 0) return "PARTIALLY_PAID";
  return "UNPAID";
}

/** Alokasikan nominal refund ke pembayaran (terbaru dulu) tanpa melebihi sisa yang bisa direfund per pembayaran. */
export function allocateRefund(
  payments: { id: string; amount: number; refunded: number }[],
  amount: number,
): { paymentId: string; amount: number }[] {
  let remaining = amount;
  const out: { paymentId: string; amount: number }[] = [];
  for (const p of payments) {
    if (remaining <= 0) break;
    const room = p.amount - p.refunded;
    if (room <= 0) continue;
    const take = Math.min(room, remaining);
    out.push({ paymentId: p.id, amount: take });
    remaining -= take;
  }
  return out;
}

// ───────────────────────── Loyalty ─────────────────────────

export function loyaltyPoints(totalPaid: number, pointsPer10k: number): number {
  return Math.floor(totalPaid / 10_000) * pointsPer10k;
}
