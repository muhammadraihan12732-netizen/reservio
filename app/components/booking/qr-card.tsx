import { QrCode } from "lucide-react";
import { Card } from "~/components/ui/card";

/** Kartu QR booking. Gambar dihasilkan server (/api/resources/qr/:token) sehingga token tidak dibuat di klien. */
export function QrCard({ token, reference }: { token: string; reference: string }) {
  return (
    <Card className="flex flex-col items-center gap-3 p-5 text-center">
      <div className="rounded-2xl bg-white p-3 shadow-lg"><img src={`/api/resources/qr/${token}`} alt={`Kode QR booking ${reference}`} width={176} height={176} className="size-44" /></div>
      <div><p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><QrCode className="size-3.5" /> Tunjukkan saat check-in</p><p className="mt-1 font-mono text-lg font-bold tracking-wider">{reference}</p></div>
    </Card>
  );
}
