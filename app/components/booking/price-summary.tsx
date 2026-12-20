import { formatRupiah } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";
import type { PriceQuote } from "~/types";

export function PriceSummary({ quote, className }: { quote: PriceQuote; className?: string }) {
  const rows: [string, string, string?][] = [
    [`${quote.quantity} × ${formatRupiah(quote.unitPrice)}`, formatRupiah(quote.subtotal)],
  ];
  if (quote.discount > 0) rows.push(["Diskon kupon", `− ${formatRupiah(quote.discount)}`, "text-success"]);
  return (
    <div className={cn("space-y-2 text-sm", className)}>
      {rows.map(([k, v, c]) => <div key={k} className="flex justify-between gap-4"><span className="text-muted-foreground">{k}</span><span className={c}>{v}</span></div>)}
      <div className="flex justify-between gap-4 border-t border-border pt-2 text-base font-bold"><span>Total</span><span>{formatRupiah(quote.total)}</span></div>
      {quote.paymentMode !== "NONE" && (
        <div className="space-y-1 rounded-lg bg-primary/10 p-3 text-xs">
          <div className="flex justify-between"><span>{quote.paymentMode === "DEPOSIT" ? "Bayar sekarang (deposit)" : "Bayar sekarang"}</span><strong>{formatRupiah(quote.requiredNow)}</strong></div>
          {quote.balanceDue > 0 && <div className="flex justify-between text-muted-foreground"><span>Sisa dibayar di lokasi</span><span>{formatRupiah(quote.balanceDue)}</span></div>}
        </div>
      )}
    </div>
  );
}
