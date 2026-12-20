/**
 * [FILE BARU] Helper respons Remix yang konsisten: redirect dengan flash,
 * JSON dengan header keamanan, dan error response terstandar.
 * Melengkapi api.server.ts (untuk resource route) dengan helper untuk UI route.
 */
import { json, redirect } from "@remix-run/node";
import { setFlash, type FlashMessage } from "~/lib/flash.server";
import { hardenApiHeaders } from "~/lib/upgrade/security-headers";
import { logStructured } from "~/lib/upgrade/logger.server";
import { randomUUID } from "node:crypto";

/** Redirect dengan flash message (sukses/error/warning/info). */
export async function redirectWithFlash(
  to: string,
  flash: FlashMessage,
  init: { headers?: HeadersInit } = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  const cookie = await setFlash(flash);
  headers.append("Set-Cookie", cookie);
  return redirect(to, { headers });
}

/** JSON response dengan header keamanan + request-id. */
export function secureJson<T>(
  data: T,
  init: { status?: number; requestId?: string } = {},
): Response {
  const requestId = init.requestId ?? randomUUID();
  return json(data, {
    status: init.status ?? 200,
    headers: hardenApiHeaders(undefined, requestId),
  });
}

/** Lempar Response 403 dengan pesan standar. */
export function forbidden(message = "Anda tidak memiliki izin untuk melakukan tindakan ini."): Response {
  return new Response(message, { status: 403 });
}

/** Lempar Response 404 dengan pesan standar. */
export function notFound(message = "Halaman atau data tidak ditemukan."): Response {
  return new Response(message, { status: 404 });
}

/** Lempar Response 400 dengan pesan. */
export function badRequest(message: string): Response {
  return new Response(message, { status: 400 });
}

/**
 * Tangkap error dari action/loader dan kembalikan Response yang aman.
 * Tidak bocorkan stack trace ke client.
 */
export function safeErrorResponse(
  err: unknown,
  fallbackMessage = "Terjadi kesalahan. Silakan coba lagi.",
): Response {
  if (err instanceof Response) return err;

  const message = err instanceof Error ? err.message : String(err);
  logStructured("error", "route.unhandled_error", {
    meta: { message: message.slice(0, 200) },
  });

  // Error dengan pesan aman yang sudah divalidasi (BookingError, ApiError, dsb.)
  const isSafeError =
    err instanceof Error &&
    ["BookingError", "ApiError", "PlanLimitError", "ZodError"].includes(
      err.constructor.name,
    );

  return new Response(isSafeError ? message : fallbackMessage, { status: 400 });
}

/**
 * Wrapper try/catch untuk action Remix.
 * Mengembalikan { ok, data } atau { ok: false, error } untuk dikirim ke UI.
 */
export async function tryCatchAction<T>(
  fn: () => Promise<T>,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    if (err instanceof Response) throw err; // redirect / throw response — biarkan Remix tangani
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan tidak terduga.";
    return { ok: false, error: message };
  }
}
