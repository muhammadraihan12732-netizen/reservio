import { useFetcher } from "@remix-run/react";
import { Children, cloneElement, createContext, isValidElement, useContext, useEffect, useRef, type FormHTMLAttributes, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { cn } from "~/lib/utils/cn";
import type { ActionResult } from "~/lib/validation/common";

type FormCtx = { pending: boolean; errors: Record<string, string> };
const FormContext = createContext<FormCtx>({ pending: false, errors: {} });
export const useFormState = () => useContext(FormContext);

/** Form berbasis fetcher: validasi server ditampilkan per-field, hasil aksi menjadi toast. */
export function ActionForm({
  children, className, action, method = "post", encType, onSuccess, resetOnSuccess = false, silentSuccess = false, ...rest
}: Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit" | "method"> & {
  method?: "post" | "put" | "delete";
  encType?: "application/x-www-form-urlencoded" | "multipart/form-data" | "text/plain";
  onSuccess?: (result: ActionResult) => void;
  resetOnSuccess?: boolean;
  silentSuccess?: boolean;
}) {
  const fetcher = useFetcher<ActionResult>();
  const ref = useRef<HTMLFormElement>(null);
  const handled = useRef<unknown>(null);
  const pending = fetcher.state !== "idle";

  useEffect(() => {
    const data = fetcher.data;
    if (!data || fetcher.state !== "idle" || handled.current === data) return;
    handled.current = data;
    if (data.ok) {
      if (data.message && !silentSuccess) toast.success(data.message);
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(data);
    } else if (data.error) {
      toast.error(data.error);
    }
  }, [fetcher.data, fetcher.state, onSuccess, resetOnSuccess, silentSuccess]);

  const errors = fetcher.data && !fetcher.data.ok ? fetcher.data.fieldErrors ?? {} : {};
  return (
    <FormContext.Provider value={{ pending, errors }}>
      <fetcher.Form ref={ref} method={method} action={action} encType={encType} className={className} noValidate={false} {...rest}>
        {children}
      </fetcher.Form>
    </FormContext.Provider>
  );
}

/** Label + kontrol + pesan error. Menyuntikkan id/aria ke elemen anak tunggal. */
export function Field({ label, name, hint, required, error, children, className }: { label: ReactNode; name: string; hint?: ReactNode; required?: boolean; error?: string; children: ReactNode; className?: string }) {
  const { errors } = useFormState();
  const message = error ?? errors[name];
  const only = Children.count(children) === 1 && isValidElement(children) ? (children as ReactElement<Record<string, unknown>>) : null;
  const control = only
    ? cloneElement(only, {
        id: (only.props.id as string | undefined) ?? name,
        name: (only.props.name as string | undefined) ?? name,
        "aria-invalid": message ? true : undefined,
        "aria-describedby": message ? `${name}-error` : hint ? `${name}-hint` : undefined,
      })
    : children;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={name}>
        {label}
        {required && <span className="ml-0.5 text-destructive" aria-hidden>*</span>}
      </Label>
      {control}
      {hint && !message && <p id={`${name}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {message && <p id={`${name}-error`} role="alert" className="text-xs font-medium text-destructive">{message}</p>}
    </div>
  );
}

export function SubmitButton({ children, name, value, ...props }: ButtonProps & { name?: string; value?: string }) {
  const { pending } = useFormState();
  return (
    <Button type="submit" name={name} value={value} loading={pending} {...props}>
      {children}
    </Button>
  );
}

/** Form untuk satu tombol aksi cepat (mis. "Tandai selesai"), tanpa dialog. */
export function QuickAction({ intent, fields, children, variant = "secondary", size = "sm", action, confirm }: { intent: string; fields?: Record<string, string>; children: ReactNode; variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; action?: string; confirm?: string }) {
  return (
    <ActionForm action={action} className="inline">
      <input type="hidden" name="intent" value={intent} />
      {Object.entries(fields ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <QuickSubmit variant={variant} size={size} confirm={confirm}>{children}</QuickSubmit>
    </ActionForm>
  );
}

function QuickSubmit({ children, variant, size, confirm }: { children: ReactNode; variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; confirm?: string }) {
  const { pending } = useFormState();
  return (
    <Button type="submit" variant={variant} size={size} loading={pending} onClick={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}>
      {children}
    </Button>
  );
}
