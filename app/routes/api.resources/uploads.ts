import type { LoaderFunctionArgs } from "@remix-run/node";
import { readLocalUpload } from "~/services/storage.server";

/**
 * Menyajikan gambar yang diunggah saat STORAGE_DRIVER=local.
 * Di production `remix-serve` hanya melayani `build/client`, sehingga file yang diunggah saat runtime
 * (public/uploads) tidak otomatis terlayani — route ini yang menanganinya. Dengan STORAGE_DRIVER=s3
 * URL gambar mengarah langsung ke bucket/CDN dan route ini tidak dipakai.
 *
 * Aman terhadap path traversal (lihat readLocalUpload) dan hanya menyajikan PNG/JPG/WebP.
 * Nama file berupa token acak, sehingga aman di-cache lama (immutable).
 */
export async function loader({ params }: LoaderFunctionArgs) {
  const rel = params["*"] ?? "";
  if (!rel || rel.includes("\0") || rel.split("/").some((p) => p === ".." || p === "." || p === "")) {
    throw new Response("Tidak ditemukan", { status: 404 });
  }
  const file = await readLocalUpload(rel);
  if (!file) throw new Response("Tidak ditemukan", { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.mime,
      "Content-Length": String(file.body.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
}
