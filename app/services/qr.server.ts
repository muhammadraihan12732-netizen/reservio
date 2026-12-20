import QRCode from "qrcode";
import { env } from "~/lib/env.server";

export function verifyUrl(qrToken: string): string {
  return `${env.APP_URL.replace(/\/$/, "")}/verify/${qrToken}`;
}

export async function qrPngBuffer(text: string, width = 320): Promise<Buffer> {
  return QRCode.toBuffer(text, { type: "png", width, margin: 1, color: { dark: "#2e1065", light: "#ffffff" } });
}
