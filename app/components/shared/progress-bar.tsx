/**
 * [FILE BARU] ProgressBar — top loading bar halaman.
 * State machine 4 fase: idle → running → completing → done.
 * Murni CSS transition, tanpa setInterval.
 */
import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "running" | "completing" | "done";

export function ProgressBar({
  loading,
  color = "var(--gradient-brand)",
}: {
  loading: boolean;
  color?: string;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const completingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (loading) {
      // Batalkan timer sebelumnya
      if (completingTimer.current) clearTimeout(completingTimer.current);
      if (doneTimer.current) clearTimeout(doneTimer.current);
      setPhase("running");
    } else {
      if (phase === "idle") return;
      setPhase("completing");
      completingTimer.current = setTimeout(() => {
        setPhase("done");
        doneTimer.current = setTimeout(() => setPhase("idle"), 400);
      }, 400);
    }
    return () => {
      if (completingTimer.current) clearTimeout(completingTimer.current);
      if (doneTimer.current) clearTimeout(doneTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  if (phase === "idle") return null;

  const width =
    phase === "running"
      ? "85%"
      : phase === "completing" || phase === "done"
        ? "100%"
        : "0%";

  const opacity = phase === "done" ? 0 : 1;

  return (
    <div
      aria-hidden
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: "2px",
        zIndex: 9999,
        pointerEvents: "none",
        opacity,
        transition:
          phase === "running"
            ? "width 8s cubic-bezier(0.1, 0.4, 0.3, 1), opacity 0.3s"
            : "width 0.4s ease, opacity 0.4s",
      }}
    >
      <div
        style={{
          height: "100%",
          width,
          background: color,
          transition: "inherit",
          boxShadow: "0 0 8px hsl(var(--primary) / 0.6)",
        }}
      />
    </div>
  );
}
