import { Badge } from "~/components/ui/badge";
import { BOOKING_STATUS, BUSINESS_STATUS, PAYMENT_RECORD_STATUS, PAYMENT_STATUS, REFUND_STATUS, REVIEW_STATUS, SUBSCRIPTION_STATUS, type BadgeTone } from "~/lib/constants/enums";

const MAPS = {
  booking: BOOKING_STATUS, payment: PAYMENT_STATUS, paymentRecord: PAYMENT_RECORD_STATUS, refund: REFUND_STATUS,
  business: BUSINESS_STATUS, subscription: SUBSCRIPTION_STATUS, review: REVIEW_STATUS,
} as const;

export function StatusBadge({ kind, value }: { kind: keyof typeof MAPS; value: string }) {
  const m = (MAPS[kind] as Record<string, { label: string; tone: BadgeTone }>)[value] ?? { label: value, tone: "muted" as BadgeTone };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
