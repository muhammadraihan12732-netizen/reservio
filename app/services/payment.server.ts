/**
 * Integration layer untuk payment gateway.
 * Provider: Midtrans Snap (produksi/sandbox) dan Mock (HANYA development; ditolak di production
 * oleh validasi env + guard di sini).
 */
import { env } from "~/lib/env.server";
import { hmacSha256, safeEqual, sha256 } from "~/lib/utils/crypto.server";
import { createHash } from "node:crypto";

export type CreateTxInput = {
  orderId: string;
  amount: number;
  customer: { name: string; email: string; phone?: string | null };
  itemName: string;
  returnUrl: string;
  expiresMinutes: number;
};
export type CreateTxResult = { redirectUrl: string; token?: string };

export type NormalizedNotification = {
  orderId: string;
  transactionId: string | null;
  transactionStatus: string;
  fraudStatus: string | null;
  paymentType: string | null;
  grossAmount: number;
  statusCode: string | null;
  raw: Record<string, unknown>;
};

export type Outcome = "PAID" | "PENDING" | "FAILED" | "EXPIRED" | "CANCELLED" | "REFUNDED";

export function mapOutcome(n: Pick<NormalizedNotification, "transactionStatus" | "fraudStatus">): Outcome {
  switch (n.transactionStatus) {
    case "settlement":
      return "PAID";
    case "capture":
      return n.fraudStatus === "challenge" ? "PENDING" : n.fraudStatus === "deny" ? "FAILED" : "PAID";
    case "pending":
    case "authorize":
      return "PENDING";
    case "expire":
      return "EXPIRED";
    case "cancel":
      return "CANCELLED";
    case "refund":
    case "partial_refund":
      return "REFUNDED";
    default:
      return "FAILED"; // deny, failure, dll.
  }
}

export type RefundInput = { orderId: string; amount: number; reason: string; refundKey: string };
export type RefundResult = { ok: boolean; providerRefundId?: string; manual?: boolean; error?: string };

export interface PaymentProvider {
  readonly name: "MIDTRANS" | "MOCK";
  createTransaction(input: CreateTxInput): Promise<CreateTxResult>;
  parseNotification(payload: unknown): { notification: NormalizedNotification; signatureValid: boolean } | null;
  /** Verifikasi server-to-server status sebenarnya. null = tidak tersedia. */
  fetchStatus(orderId: string): Promise<NormalizedNotification | null>;
  refund(input: RefundInput): Promise<RefundResult>;
}

// ───────────────────────── Midtrans ─────────────────────────

function midtransBases() {
  return env.MIDTRANS_IS_PRODUCTION
    ? { snap: "https://app.midtrans.com/snap/v1/transactions", core: "https://api.midtrans.com/v2" }
    : { snap: "https://app.sandbox.midtrans.com/snap/v1/transactions", core: "https://api.sandbox.midtrans.com/v2" };
}

function midtransAuth() {
  return `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString("base64")}`;
}

function normalizeMidtrans(p: Record<string, unknown>): NormalizedNotification {
  return {
    orderId: String(p.order_id ?? ""),
    transactionId: p.transaction_id ? String(p.transaction_id) : null,
    transactionStatus: String(p.transaction_status ?? ""),
    fraudStatus: p.fraud_status ? String(p.fraud_status) : null,
    paymentType: p.payment_type ? String(p.payment_type) : null,
    grossAmount: Math.round(Number(p.gross_amount ?? 0)),
    statusCode: p.status_code ? String(p.status_code) : null,
    raw: p,
  };
}

export function midtransSignature(orderId: string, statusCode: string, grossAmount: string, serverKey: string): string {
  return createHash("sha512").update(orderId + statusCode + grossAmount + serverKey).digest("hex");
}

const midtrans: PaymentProvider = {
  name: "MIDTRANS",

  async createTransaction(input) {
    const res = await fetch(midtransBases().snap, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: midtransAuth() },
      body: JSON.stringify({
        transaction_details: { order_id: input.orderId, gross_amount: input.amount },
        item_details: [{ id: input.orderId, price: input.amount, quantity: 1, name: input.itemName.slice(0, 50) }],
        customer_details: { first_name: input.customer.name.slice(0, 60), email: input.customer.email, phone: input.customer.phone ?? undefined },
        callbacks: { finish: input.returnUrl },
        expiry: { unit: "minutes", duration: Math.max(1, input.expiresMinutes) },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { token?: string; redirect_url?: string; error_messages?: string[] };
    if (!res.ok || !data.redirect_url) {
      throw new Error(`Midtrans menolak transaksi: ${data.error_messages?.join(", ") ?? res.status}`);
    }
    return { redirectUrl: data.redirect_url, token: data.token };
  },

  parseNotification(payload) {
    if (!payload || typeof payload !== "object") return null;
    const p = payload as Record<string, unknown>;
    if (!p.order_id || !p.status_code || p.gross_amount === undefined || !p.signature_key) return null;
    const expected = midtransSignature(String(p.order_id), String(p.status_code), String(p.gross_amount), env.MIDTRANS_SERVER_KEY);
    const signatureValid = safeEqual(expected, String(p.signature_key));
    return { notification: normalizeMidtrans(p), signatureValid };
  },

  async fetchStatus(orderId) {
    const res = await fetch(`${midtransBases().core}/${encodeURIComponent(orderId)}/status`, {
      headers: { Accept: "application/json", Authorization: midtransAuth() },
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || !data.transaction_status) return null;
    return normalizeMidtrans({ ...data, order_id: data.order_id ?? orderId });
  },

  async refund(input) {
    const res = await fetch(`${midtransBases().core}/${encodeURIComponent(input.orderId)}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: midtransAuth() },
      body: JSON.stringify({ refund_key: input.refundKey, amount: input.amount, reason: input.reason.slice(0, 200) }),
    });
    const data = (await res.json().catch(() => ({}))) as { status_code?: string; status_message?: string; refund_key?: string };
    if (data.status_code === "200") return { ok: true, providerRefundId: data.refund_key ?? input.refundKey };
    // Banyak metode (mis. transfer bank/VA) tidak mendukung refund langsung → perlu proses manual.
    return { ok: false, manual: true, error: data.status_message ?? `HTTP ${res.status}` };
  },
};

// ───────────────────────── Mock (dev only) ─────────────────────────

export function mockSignature(orderId: string, status: string, amount: number): string {
  return hmacSha256(env.SESSION_SECRET, `${orderId}|${status}|${amount}`);
}

export function buildMockNotification(orderId: string, amount: number, status: "settlement" | "deny" | "expire" | "cancel") {
  return {
    order_id: orderId,
    transaction_id: `mock-${sha256(`${orderId}:${status}`).slice(0, 16)}`,
    transaction_status: status,
    payment_type: "mock",
    gross_amount: String(amount),
    status_code: status === "settlement" ? "200" : "202",
    signature_key: mockSignature(orderId, status, amount),
  };
}

const mock: PaymentProvider = {
  name: "MOCK",

  async createTransaction(input) {
    if (env.isProd) throw new Error("Provider mock tidak boleh dipakai di production.");
    return { redirectUrl: `${env.APP_URL}/pay/mock/${encodeURIComponent(input.orderId)}`, token: undefined };
  },

  parseNotification(payload) {
    if (env.isProd || !payload || typeof payload !== "object") return null;
    const p = payload as Record<string, unknown>;
    if (!p.order_id || !p.signature_key) return null;
    const n = normalizeMidtrans(p);
    const signatureValid = safeEqual(mockSignature(n.orderId, n.transactionStatus, n.grossAmount), String(p.signature_key));
    return { notification: n, signatureValid };
  },

  async fetchStatus() {
    return null; // mock: percaya payload yang sudah ditandatangani
  },

  async refund(input) {
    if (env.isProd) return { ok: false, error: "Provider mock tidak boleh dipakai di production." };
    return { ok: true, providerRefundId: `mock-refund-${input.refundKey}` };
  },
};

export function getPaymentProvider(): PaymentProvider {
  if (env.PAYMENT_PROVIDER === "midtrans") return midtrans;
  if (env.isProd) throw new Error("PAYMENT_PROVIDER=mock tidak diizinkan di production.");
  return mock;
}

export function getProviderByName(name: "MIDTRANS" | "MOCK" | "MANUAL"): PaymentProvider | null {
  if (name === "MIDTRANS") return midtrans;
  if (name === "MOCK" && !env.isProd) return mock;
  return null;
}
