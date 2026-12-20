import { describe, expect, it } from "vitest";
import {
  allocateRefund, canTransition, couponDiscount, derivePaymentStatus, isActiveStatus, loyaltyPoints, quote, refundAmount, refundPercentFor, TRANSITIONS, unitPrice,
  type BookingStatus, type PricedService,
} from "~/modules/bookings/bookings.rules";

const svc = (o: Partial<PricedService> = {}): PricedService => ({ price: 100_000, discountPrice: null, paymentMode: "NONE", depositType: "PERCENT", depositValue: 0, ...o });

describe("transisi status booking", () => {
  it("mengizinkan alur normal", () => {
    expect(canTransition("PENDING", "CONFIRMED")).toBe(true);
    expect(canTransition("CONFIRMED", "CHECKED_IN")).toBe(true);
    expect(canTransition("CHECKED_IN", "COMPLETED")).toBe(true);
  });
  it("status akhir tidak bisa berubah lagi", () => {
    for (const s of ["COMPLETED", "CANCELLED", "EXPIRED", "NO_SHOW"] as BookingStatus[]) {
      expect(TRANSITIONS[s]).toEqual([]);
      expect(canTransition(s, "CONFIRMED")).toBe(false);
    }
  });
  it("menolak lompatan yang tidak sah", () => {
    expect(canTransition("PENDING", "COMPLETED")).toBe(false);
    expect(canTransition("PENDING", "NO_SHOW")).toBe(false);
    expect(canTransition("CHECKED_IN", "NO_SHOW")).toBe(false);
  });
  it("status aktif = menahan slot", () => {
    expect(isActiveStatus("PENDING")).toBe(true);
    expect(isActiveStatus("CHECKED_IN")).toBe(true);
    expect(isActiveStatus("EXPIRED")).toBe(false);
    expect(isActiveStatus("CANCELLED")).toBe(false);
  });
});

describe("harga & kupon", () => {
  it("memakai harga diskon hanya bila lebih murah", () => {
    expect(unitPrice({ price: 100_000, discountPrice: 80_000 })).toBe(80_000);
    expect(unitPrice({ price: 100_000, discountPrice: 120_000 })).toBe(100_000);
    expect(unitPrice({ price: 100_000, discountPrice: null })).toBe(100_000);
  });
  it("kupon persen dibulatkan ke bawah dan dibatasi maxDiscount", () => {
    expect(couponDiscount({ type: "PERCENT", value: 10, maxDiscount: null, minAmount: 0 }, 99_999)).toBe(9_999);
    expect(couponDiscount({ type: "PERCENT", value: 50, maxDiscount: 30_000, minAmount: 0 }, 200_000)).toBe(30_000);
  });
  it("kupon nominal tidak boleh melebihi subtotal", () => {
    expect(couponDiscount({ type: "FIXED", value: 500_000, maxDiscount: null, minAmount: 0 }, 100_000)).toBe(100_000);
  });
  it("kupon tidak berlaku di bawah minimum belanja", () => {
    expect(couponDiscount({ type: "FIXED", value: 25_000, maxDiscount: null, minAmount: 150_000 }, 149_999)).toBe(0);
    expect(couponDiscount({ type: "FIXED", value: 25_000, maxDiscount: null, minAmount: 150_000 }, 150_000)).toBe(25_000);
  });
});

describe("quote()", () => {
  it("tanpa pembayaran di muka", () => {
    const q = quote(svc(), 2);
    expect(q).toMatchObject({ subtotal: 200_000, total: 200_000, requiredNow: 0, balanceDue: 200_000, paymentMode: "NONE" });
  });
  it("bayar penuh", () => {
    const q = quote(svc({ paymentMode: "FULL" }), 1);
    expect(q.requiredNow).toBe(100_000);
    expect(q.balanceDue).toBe(0);
  });
  it("deposit persen dibulatkan ke atas", () => {
    const q = quote(svc({ price: 99_999, paymentMode: "DEPOSIT", depositType: "PERCENT", depositValue: 30 }), 1);
    expect(q.requiredNow).toBe(30_000); // ceil(29999.7)
    expect(q.balanceDue).toBe(69_999);
    expect(q.paymentMode).toBe("DEPOSIT");
  });
  it("deposit nominal tidak melebihi total", () => {
    const q = quote(svc({ paymentMode: "DEPOSIT", depositType: "FIXED", depositValue: 500_000 }), 1);
    expect(q.requiredNow).toBe(100_000);
    expect(q.paymentMode).toBe("FULL");
  });
  it("deposit 0 menjadi tanpa pembayaran", () => {
    expect(quote(svc({ paymentMode: "DEPOSIT", depositValue: 0 }), 1).paymentMode).toBe("NONE");
  });
  it("total 0 setelah kupon tidak memerlukan pembayaran", () => {
    const q = quote(svc({ paymentMode: "FULL" }), 1, { type: "FIXED", value: 100_000, maxDiscount: null, minAmount: 0 });
    expect(q.total).toBe(0);
    expect(q.requiredNow).toBe(0);
    expect(q.paymentMode).toBe("NONE");
  });
  it("harga dihitung per orang", () => {
    expect(quote(svc({ price: 50_000, discountPrice: 40_000 }), 3).subtotal).toBe(120_000);
  });
});

describe("kebijakan refund", () => {
  const tiers = [{ hoursBefore: 24, percent: 50 }, { hoursBefore: 48, percent: 100 }]; // sengaja tidak terurut
  it("memilih tier tertinggi yang terpenuhi", () => {
    expect(refundPercentFor(tiers, 72)).toBe(100);
    expect(refundPercentFor(tiers, 48)).toBe(100);
    expect(refundPercentFor(tiers, 47.9)).toBe(50);
    expect(refundPercentFor(tiers, 24)).toBe(50);
  });
  it("0% bila di bawah tier terendah atau sudah lewat", () => {
    expect(refundPercentFor(tiers, 23.9)).toBe(0);
    expect(refundPercentFor(tiers, -1)).toBe(0);
    expect(refundPercentFor([], 100)).toBe(0);
  });
  it("tidak memutasi array tier", () => {
    const copy = JSON.parse(JSON.stringify(tiers));
    refundPercentFor(tiers, 30);
    expect(tiers).toEqual(copy);
  });
  it("nominal refund dibulatkan ke bawah dan dijepit 0–100%", () => {
    expect(refundAmount(99_999, 50)).toBe(49_999);
    expect(refundAmount(100_000, 150)).toBe(100_000);
    expect(refundAmount(100_000, -10)).toBe(0);
  });
});

describe("status pembayaran turunan", () => {
  const b = (o: Partial<Parameters<typeof derivePaymentStatus>[0]>) => ({ totalAmount: 100_000, requiredPayment: 100_000, paidAmount: 0, refundedAmount: 0, ...o });
  it("belum dibayar / sebagian / lunas", () => {
    expect(derivePaymentStatus(b({}))).toBe("UNPAID");
    expect(derivePaymentStatus(b({ paidAmount: 30_000 }))).toBe("PARTIALLY_PAID");
    expect(derivePaymentStatus(b({ paidAmount: 100_000 }))).toBe("PAID");
  });
  it("tidak memerlukan pembayaran", () => {
    expect(derivePaymentStatus(b({ totalAmount: 0, requiredPayment: 0 }))).toBe("NOT_REQUIRED");
    expect(derivePaymentStatus(b({ requiredPayment: 0 }))).toBe("UNPAID");
  });
  it("refund sebagian vs penuh", () => {
    expect(derivePaymentStatus(b({ paidAmount: 100_000, refundedAmount: 50_000 }))).toBe("PARTIALLY_REFUNDED");
    expect(derivePaymentStatus(b({ paidAmount: 100_000, refundedAmount: 100_000 }))).toBe("REFUNDED");
  });
});

describe("allocateRefund()", () => {
  it("mengalokasikan sesuai urutan tanpa melebihi sisa per pembayaran", () => {
    const r = allocateRefund([{ id: "a", amount: 30_000, refunded: 10_000 }, { id: "b", amount: 70_000, refunded: 0 }], 50_000);
    expect(r).toEqual([{ paymentId: "a", amount: 20_000 }, { paymentId: "b", amount: 30_000 }]);
  });
  it("melewati pembayaran yang sudah habis direfund", () => {
    expect(allocateRefund([{ id: "a", amount: 10_000, refunded: 10_000 }, { id: "b", amount: 10_000, refunded: 0 }], 5_000)).toEqual([{ paymentId: "b", amount: 5_000 }]);
  });
  it("hasilnya tidak pernah melebihi total yang diminta", () => {
    const total = allocateRefund([{ id: "a", amount: 5_000, refunded: 0 }], 99_000).reduce((a, x) => a + x.amount, 0);
    expect(total).toBe(5_000);
  });
  it("nominal 0 menghasilkan daftar kosong", () => {
    expect(allocateRefund([{ id: "a", amount: 5_000, refunded: 0 }], 0)).toEqual([]);
  });
});

describe("poin loyalitas", () => {
  it("per kelipatan Rp 10.000", () => {
    expect(loyaltyPoints(99_999, 1)).toBe(9);
    expect(loyaltyPoints(100_000, 2)).toBe(20);
    expect(loyaltyPoints(5_000, 1)).toBe(0);
  });
});
