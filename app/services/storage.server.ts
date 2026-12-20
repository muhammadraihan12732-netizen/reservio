import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "~/lib/env.server";
import { randomToken } from "~/lib/utils/crypto.server";

const MAX_BYTES = 5 * 1024 * 1024;

type Detected = { ext: "png" | "jpg" | "webp"; mime: string };

/** Deteksi tipe file dari magic bytes — nama/MIME dari klien tidak dipercaya. */
export function detectImageType(buf: Uint8Array): Detected | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    buf.length > 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export class UploadError extends Error {}

let s3: S3Client | null = null;
function getS3() {
  s3 ??= new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: !!env.S3_ENDPOINT,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  return s3;
}

/**
 * Menyimpan gambar. `folder` harus berupa konstanta di sisi server (bukan input pengguna),
 * mis. `businesses/<id>/services`.
 */
export async function saveImage(file: File, folder: string): Promise<{ url: string; key: string }> {
  if (!(file instanceof File) || file.size === 0) throw new UploadError("File tidak ditemukan.");
  if (file.size > MAX_BYTES) throw new UploadError("Ukuran gambar maksimal 5 MB.");
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(buf);
  if (!type) throw new UploadError("Format gambar harus PNG, JPG, atau WebP.");

  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "");
  const key = `${safeFolder}/${randomToken(12)}.${type.ext}`;

  if (env.STORAGE_DRIVER === "s3") {
    if (!env.S3_BUCKET) throw new UploadError("S3_BUCKET belum dikonfigurasi.");
    await getS3().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: buf,
        ContentType: type.mime,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    const base = env.S3_PUBLIC_URL.replace(/\/$/, "");
    return { key, url: `${base}/${key}` };
  }

  const root = path.resolve(env.LOCAL_UPLOAD_DIR);
  const target = path.join(root, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buf);
  return { key, url: `/uploads/${key}` };
}

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** Membaca file lokal untuk route /uploads/* (dengan perlindungan path traversal). */
export async function readLocalUpload(relPath: string): Promise<{ body: Buffer; mime: string } | null> {
  const root = path.resolve(env.LOCAL_UPLOAD_DIR);
  const target = path.resolve(root, relPath);
  if (!target.startsWith(root + path.sep)) return null;
  const ext = path.extname(target).slice(1).toLowerCase();
  const mime = MIME[ext];
  if (!mime) return null;
  try {
    return { body: await readFile(target), mime };
  } catch {
    return null;
  }
}
