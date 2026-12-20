import { useEffect } from "react";
import { toast } from "sonner";

export function FlashToaster({ flash }: { flash: { type: "success" | "error" | "info"; message: string } | null }) {
  useEffect(() => {
    if (!flash) return;
    if (flash.type === "success") toast.success(flash.message);
    else if (flash.type === "error") toast.error(flash.message);
    else toast.info(flash.message);
  }, [flash]);
  return null;
}
