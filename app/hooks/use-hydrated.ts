import { useEffect, useState } from "react";

/** true setelah komponen ter-hidrasi di browser (untuk widget yang hanya jalan di klien, mis. FullCalendar). */
export function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}
