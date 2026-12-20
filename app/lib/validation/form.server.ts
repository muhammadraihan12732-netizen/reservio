import { z } from "zod";
import { env } from "~/lib/env.server";
import { fail, zodFieldErrors, type ActionFail } from "./common";

/**
 * Perlindungan CSRF: untuk metode yang mengubah state kita memverifikasi header Origin/Referer
 * (OWASP "Verifying Origin With Standard Headers") di atas cookie SameSite=Lax.
 */
export function assertSameOrigin(request: Request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const source = request.headers.get("origin") ?? safeOrigin(request.headers.get("referer"));
  if (!source) {
    if (env.isProd) throw new Response("Permintaan ditolak (origin tidak ada).", { status: 403 });
    return;
  }
  const allowed = new Set<string>();
  allowed.add(new URL(env.APP_URL).host);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) allowed.add(host);
  try {
    if (!allowed.has(new URL(source).host)) {
      throw new Response("Permintaan lintas-origin ditolak.", { status: 403 });
    }
  } catch (e) {
    if (e instanceof Response) throw e;
    throw new Response("Origin tidak valid.", { status: 403 });
  }
}

function safeOrigin(ref: string | null) {
  if (!ref) return null;
  try {
    return new URL(ref).origin;
  } catch {
    return null;
  }
}

export type FormObject = Record<string, string | string[] | File>;

export async function readFormObject(request: Request): Promise<FormObject> {
  const fd = await request.formData();
  const out: FormObject = {};
  for (const key of new Set(fd.keys())) {
    const values = fd.getAll(key);
    const first = values[0];
    out[key] = values.length > 1 ? (values as unknown as string[]) : (first as string | File);
  }
  return out;
}

type Parsed<T> = { ok: true; data: T; raw: FormObject } | { ok: false; error: ActionFail };

/** Cek origin, baca form, lalu validasi di server memakai Zod. */
export async function parseForm<S extends z.ZodTypeAny>(request: Request, schema: S): Promise<Parsed<z.infer<S>>> {
  assertSameOrigin(request);
  const raw = await readFormObject(request);
  const result = schema.safeParse(raw);
  if (!result.success) {
    const fieldErrors = zodFieldErrors(result.error);
    const first = Object.values(fieldErrors)[0];
    return { ok: false, error: fail(first ?? "Periksa kembali isian Anda.", fieldErrors) };
  }
  return { ok: true, data: result.data, raw };
}

export function parseQuery<S extends z.ZodTypeAny>(request: Request, schema: S): z.infer<S> {
  const url = new URL(request.url);
  const obj: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    obj[k] = v;
  });
  const res = schema.safeParse(obj);
  if (!res.success) {
    return schema.parse({});
  }
  return res.data;
}
