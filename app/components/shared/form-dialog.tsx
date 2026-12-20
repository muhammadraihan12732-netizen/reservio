import { useState, type ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { ActionForm, SubmitButton } from "./form";

/** Dialog berisi form aksi. Menutup otomatis saat server mengembalikan ok. */
export function FormDialog({
  trigger, title, description, children, intent, submitLabel = "Simpan", destructive, wide, action, encType, fields,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  intent?: string;
  submitLabel?: string;
  destructive?: boolean;
  wide?: boolean;
  action?: string;
  encType?: "multipart/form-data";
  fields?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide={wide}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ActionForm action={action} encType={encType} className="space-y-4" onSuccess={() => setOpen(false)}>
          {intent && <input type="hidden" name="intent" value={intent} />}
          {Object.entries(fields ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <SubmitButton variant={destructive ? "destructive" : "default"}>{submitLabel}</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

/** Konfirmasi tindakan berisiko (hapus, batalkan, dsb.). */
export function ConfirmDialog({ trigger, title, description, intent, fields, confirmLabel = "Ya, lanjutkan", action }: { trigger: ReactNode; title: string; description?: ReactNode; intent: string; fields?: Record<string, string>; confirmLabel?: string; action?: string }) {
  return (
    <FormDialog trigger={trigger} title={title} description={description} intent={intent} fields={fields} submitLabel={confirmLabel} destructive action={action} />
  );
}
