/**
 * [FILE BARU] Komponen transisi halaman & section.
 * Murni CSS animation (tidak butuh framer-motion).
 */
import { type ReactNode } from "react";
import { cn } from "~/lib/utils/cn";

/** Wrapper fade-in untuk seluruh halaman. */
export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("animate-fade-in", className)}>
      {children}
    </div>
  );
}

/** Wrapper slide-up untuk section individual dengan opsional delay. */
export function SectionTransition({
  children,
  delay = 100,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("animate-slide-up", className)}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/** Grid kartu responsif 1→2→3/4 kolom. */
export function CardGrid({
  children,
  cols = 3,
  className,
}: {
  children: ReactNode;
  cols?: 2 | 3 | 4;
  className?: string;
}) {
  const colClass =
    cols === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : cols === 4
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div className={cn("grid gap-4", colClass, className)}>
      {children}
    </div>
  );
}

/** Item animasi stagger — gunakan di dalam CardGrid atau list. */
export function StaggerItem({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("animate-scale-in", className)}
      style={{ animationDelay: `${index * 60}ms` }}
    >
      {children}
    </div>
  );
}

/** Section dengan scroll-reveal (class .reveal diaktifkan JS upgrade-interactive.js). */
export function RevealSection({
  children,
  direction = "up",
  className,
}: {
  children: ReactNode;
  direction?: "up" | "left" | "right" | "scale";
  className?: string;
}) {
  const dirClass =
    direction === "left"
      ? "reveal reveal--left"
      : direction === "right"
        ? "reveal reveal--right"
        : direction === "scale"
          ? "reveal reveal--scale"
          : "reveal";

  return <div className={cn(dirClass, className)}>{children}</div>;
}
