/**
 * Barrel komponen formulir. Implementasi tinggal di `components/shared/{form,form-dialog}.tsx`
 * (dipakai bersama oleh semua area), di sini hanya diekspor ulang agar impor form konsisten:
 *   import { ActionForm, Field, SubmitButton, FormDialog, ConfirmDialog } from "~/components/forms";
 */
export { ActionForm, Field, SubmitButton, QuickAction, useFormState } from "~/components/shared/form";
export { FormDialog, ConfirmDialog } from "~/components/shared/form-dialog";
