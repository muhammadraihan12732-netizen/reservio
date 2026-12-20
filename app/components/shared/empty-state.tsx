import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@remix-run/react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils/cn";

type ActionProp =
  | ReactNode
  | { label: string; href?: string; onClick?: () => void };

function isActionObject(a: ActionProp): a is { label: string; href?: string; onClick?: () => void } {
  return a !== null && typeof a === "object" && !Array.isArray(a) && "label" in (a as object);
}

const SIZE_STYLES = {
  sm: {
    wrapper: "py-8",
    icon:    "size-10",
    iconBox: "size-11",
    title:   "text-sm",
    desc:    "text-xs",
  },
  md: {
    wrapper: "py-14",
    icon:    "size-7",
    iconBox: "size-14",
    title:   "text-base",
    desc:    "text-sm",
  },
  lg: {
    wrapper: "py-20",
    icon:    "size-9",
    iconBox: "size-16",
    title:   "text-lg",
    desc:    "text-sm",
  },
};

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  size = "md",
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  /**
   * Dapat berupa ReactNode (backward-compatible), atau objek
   * `{ label, href?, onClick? }` untuk tombol aksi otomatis.
   */
  action?: ActionProp;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const s = SIZE_STYLES[size];

  let actionNode: ReactNode = null;
  if (action !== undefined && action !== null) {
    if (isActionObject(action)) {
      const { label, href, onClick } = action;
      if (href) {
        actionNode = (
          <Button asChild size={size === "sm" ? "sm" : "default"}>
            <Link to={href}>{label}</Link>
          </Button>
        );
      } else {
        actionNode = (
          <Button size={size === "sm" ? "sm" : "default"} onClick={onClick}>
            {label}
          </Button>
        );
      }
    } else {
      actionNode = action as ReactNode;
    }
  }

  return (
    <div
      className={cn(
        "animate-fade-in flex flex-col items-center justify-center gap-3 px-6 text-center",
        s.wrapper,
        className,
      )}
    >
      <span
        className={cn(
          "flex items-center justify-center rounded-2xl bg-primary/10 text-primary",
          s.iconBox,
        )}
      >
        <Icon className={s.icon} />
      </span>
      <div className="space-y-1">
        <p className={cn("font-semibold", s.title)}>{title}</p>
        {description && (
          <p className={cn("mx-auto max-w-sm text-muted-foreground", s.desc)}>
            {description}
          </p>
        )}
      </div>
      {actionNode}
    </div>
  );
}
