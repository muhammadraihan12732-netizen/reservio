import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { z } from "zod";
import { requireBusiness, requireUser } from "~/lib/auth.server";
import { assertSameOrigin } from "~/lib/validation/form.server";
import { saveImage } from "~/services/storage.server";
import { setBusinessImage } from "~/modules/businesses/businesses.server";
import { setServiceImage } from "~/modules/services/services.server";
import { setAvatar } from "~/modules/users/users.server";
import { safeAction } from "~/lib/errors.server";
import { fail, success, zId } from "~/lib/validation/common";
import { rateLimit } from "~/lib/rate-limit.server";
import { audit } from "~/lib/audit.server";

const kinds = z.enum(["business-logo", "business-cover", "service", "avatar"]);

/** Upload gambar: cek izin → validasi magic bytes & ukuran (di saveImage) → simpan di folder yang ditentukan server. */
export async function action({ request }: ActionFunctionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const kind = kinds.safeParse(form.get("kind"));
  const file = form.get("file");
  if (!kind.success || !(file instanceof File) || file.size === 0) return json(fail("Berkas atau jenis unggahan tidak valid."), { status: 400 });

  return safeAction(async () => {
    if (kind.data === "avatar") {
      const user = await requireUser(request);
      if (!rateLimit(`upload:${user.id}`, { limit: 20, windowMs: 3_600_000 }).ok) return fail("Terlalu banyak unggahan. Coba lagi nanti.");
      const { url } = await saveImage(file, `users/${user.id}`);
      await setAvatar(user.id, url);
      return success("Foto profil diperbarui.");
    }

    const ctx = await requireBusiness(request, kind.data === "service" ? "service:manage" : "business:update");
    if (!rateLimit(`upload:${ctx.user.id}`, { limit: 60, windowMs: 3_600_000 }).ok) return fail("Terlalu banyak unggahan. Coba lagi nanti.");

    if (kind.data === "service") {
      const serviceId = zId.safeParse(form.get("targetId"));
      if (!serviceId.success) return fail("Layanan tidak valid.");
      const { url } = await saveImage(file, `businesses/${ctx.businessId}/services`);
      await setServiceImage(ctx.businessId, serviceId.data, url);
    } else {
      const { url } = await saveImage(file, `businesses/${ctx.businessId}/branding`);
      await setBusinessImage(ctx.businessId, kind.data === "business-logo" ? "logo" : "cover", url);
    }
    await audit({ actorId: ctx.user.id, businessId: ctx.businessId, action: "upload.image", entity: kind.data, request });
    return success("Gambar diunggah.");
  });
}
