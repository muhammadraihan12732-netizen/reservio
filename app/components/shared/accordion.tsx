/**
 * [FILE BARU] Accordion animasi — tanpa Radix, menggunakan CSS transition max-height.
 * Mendukung mode single (hanya satu terbuka) dan multi.
 */
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "~/lib/utils/cn";

export type AccordionItem = {
  id: string;
  trigger: ReactNode;
  content: ReactNode;
};

export function Accordion({
  items,
  mode = "single",
  defaultOpen,
  className,
}: {
  items: AccordionItem[];
  mode?: "single" | "multi";
  defaultOpen?: string[];
  className?: string;
}) {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set(defaultOpen ?? []));

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (mode === "single") next.clear();
        next.add(id);
      }
      return next;
    });
  };

  return (
    <div className={cn("divide-y divide-border rounded-xl border border-border", className)}>
      {items.map((item) => {
        const isOpen = openIds.has(item.id);
        return (
          <div key={item.id}>
            <button
              type="button"
              onClick={() => toggle(item.id)}
              aria-expanded={isOpen}
              aria-controls={`acc-content-${item.id}`}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-medium transition-colors hover:bg-accent/40"
            >
              <span>{item.trigger}</span>
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform duration-300",
                  isOpen && "rotate-180",
                )}
              />
            </button>
            <div
              id={`acc-content-${item.id}`}
              role="region"
              className={cn(
                "overflow-hidden transition-all duration-300",
                isOpen ? "max-h-[2000px] opacity-100" : "max-h-0 opacity-0",
              )}
            >
              <div className="px-5 pb-4 pt-1 text-sm text-muted-foreground">
                {item.content}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
