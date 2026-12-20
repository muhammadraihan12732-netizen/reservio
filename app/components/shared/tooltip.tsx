/**
 * [FILE BARU] Tooltip komponen React (melengkapi data-tooltip CSS attribute).
 * Ringan: tanpa Radix, murni CSS + state.
 */
import { useState, useRef, useId, type ReactNode } from "react";
import { cn } from "~/lib/utils/cn";

type TooltipPosition = "top" | "bottom" | "left" | "right";

export function Tooltip({
  content,
  children,
  position = "top",
  className,
}: {
  content: ReactNode;
  children: ReactNode;
  position?: TooltipPosition;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();

  const posClass: Record<TooltipPosition, string> = {
    top:    "bottom-full left-1/2 -translate-x-1/2 mb-2",
    bottom: "top-full  left-1/2 -translate-x-1/2 mt-2",
    left:   "right-full top-1/2 -translate-y-1/2 mr-2",
    right:  "left-full  top-1/2 -translate-y-1/2 ml-2",
  };

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      <span aria-describedby={id}>{children}</span>
      <span
        id={id}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-border",
          "bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-[var(--shadow-md)]",
          "transition-all duration-150",
          posClass[position],
          visible
            ? "opacity-100 scale-100"
            : "opacity-0 scale-95 pointer-events-none",
          className,
        )}
      >
        {content}
      </span>
    </span>
  );
}
