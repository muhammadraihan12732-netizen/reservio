/** Tipe bersama untuk komponen klien (hasil serialisasi JSON dari loader). */

export type Option = { value: string; label: string };

export type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

export type ChartPoint = { label: string; value: number; [k: string]: string | number };

export type SlotDTO = {
  startsAt: string; // ISO
  endsAt: string;
  staffId: string | null;
  staffName: string | null;
  resourceId: string | null;
  spotsLeft: number;
};

export type PriceQuote = {
  unitPrice: number;
  quantity: number;
  subtotal: number;
  discount: number;
  total: number;
  requiredNow: number;
  balanceDue: number;
  paymentMode: "NONE" | "DEPOSIT" | "FULL";
};

export type CalendarEventDTO = {
  id: string;
  title: string;
  start: string;
  end: string;
  color?: string;
  url?: string;
  extendedProps?: Record<string, unknown>;
};
