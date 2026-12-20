import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildMockNotification, mapOutcome, midtransSignature, mockSignature } from "~/services/payment.server";

describe("mapOutcome (status Midtrans → hasil internal)", () => {
  const m = (transactionStatus: string, fraudStatus: string | null = null) => mapOutcome({ transactionStatus, fraudStatus });
  it("settlement = PAID", () => expect(m("settlement")).toBe("PAID"));
  it("capture bergantung status fraud", () => {
    expect(m("capture", "accept")).toBe("PAID");
    expect(m("capture", "challenge")).toBe("PENDING");
    expect(m("capture", "deny")).toBe("FAILED");
  });
  it("pending/authorize = PENDING", () => {
    expect(m("pending")).toBe("PENDING");
    expect(m("authorize")).toBe("PENDING");
  });
  it("expire, cancel, refund", () => {
    expect(m("expire")).toBe("EXPIRED");
    expect(m("cancel")).toBe("CANCELLED");
    expect(m("refund")).toBe("REFUNDED");
    expect(m("partial_refund")).toBe("REFUNDED");
  });
  it("status tak dikenal dianggap gagal (fail-closed), bukan sukses", () => {
    expect(m("deny")).toBe("FAILED");
    expect(m("sesuatu-yang-baru")).toBe("FAILED");
  });
});

describe("tanda tangan webhook", () => {
  it("midtransSignature = SHA512(order_id + status_code + gross_amount + server_key)", () => {
    const expected = createHash("sha512").update("ORD-1" + "200" + "150000.00" + "KEY").digest("hex");
    expect(midtransSignature("ORD-1", "200", "150000.00", "KEY")).toBe(expected);
  });
  it("berubah bila salah satu komponen berubah", () => {
    const base = midtransSignature("ORD-1", "200", "150000.00", "KEY");
    expect(midtransSignature("ORD-2", "200", "150000.00", "KEY")).not.toBe(base);
    expect(midtransSignature("ORD-1", "200", "150001.00", "KEY")).not.toBe(base);
    expect(midtransSignature("ORD-1", "200", "150000.00", "KEY2")).not.toBe(base);
  });
  it("mock: notifikasi yang dibangun memakai signature yang konsisten", () => {
    const n = buildMockNotification("ORD-9", 90_000, "settlement") as Record<string, unknown>;
    expect(n.order_id).toBe("ORD-9");
    expect(n.transaction_status).toBe("settlement");
    expect(mockSignature("ORD-9", "settlement", 90_000)).toBe(mockSignature("ORD-9", "settlement", 90_000));
    expect(mockSignature("ORD-9", "settlement", 90_000)).not.toBe(mockSignature("ORD-9", "settlement", 90_001));
  });
});
