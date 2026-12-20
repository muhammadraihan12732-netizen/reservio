/** Konstanta segmen pelanggan — aman dipakai di sisi klien (bukan modul .server). */
export type Segment = "new" | "regular" | "vip" | "inactive" | "blacklisted";

export const SEGMENT_LABEL: Record<Segment, string> = { new: "Baru", regular: "Reguler", vip: "VIP", inactive: "Tidak aktif", blacklisted: "Blacklist" };
