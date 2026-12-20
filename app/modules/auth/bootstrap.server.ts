import { db } from "~/lib/db.server";
import { ALL_PERMISSIONS, PERMISSION_CATALOG, ROLE_DEFINITIONS, type RoleKey } from "~/lib/constants/permissions";
import { DEFAULT_PLANS } from "~/modules/subscriptions/plans";

export const DEFAULT_CATEGORIES = [
  { name: "Salon & Kecantikan", slug: "salon-kecantikan", icon: "Scissors" },
  { name: "Barbershop", slug: "barbershop", icon: "Scissors" },
  { name: "Spa & Pijat", slug: "spa-pijat", icon: "Flower2" },
  { name: "Klinik & Kesehatan", slug: "klinik-kesehatan", icon: "Stethoscope" },
  { name: "Olahraga & Fitness", slug: "olahraga-fitness", icon: "Dumbbell" },
  { name: "Restoran & Kafe", slug: "restoran-kafe", icon: "UtensilsCrossed" },
  { name: "Studio & Foto", slug: "studio-foto", icon: "Camera" },
  { name: "Pendidikan & Kursus", slug: "pendidikan-kursus", icon: "GraduationCap" },
  { name: "Lainnya", slug: "lainnya", icon: "Sparkles" },
];

export const DEFAULT_PLATFORM_SETTINGS: Record<string, unknown> = {
  appName: "Reservio",
  supportEmail: "support@reservio.local",
  allowBusinessRegistration: true,
  allowCustomerRegistration: true,
  maintenanceMode: false,
  maintenanceMessage: "Reservio sedang dalam pemeliharaan. Silakan kembali beberapa saat lagi.",
};

/** Data inti yang WAJIB ada di setiap environment (dev & production). Idempoten. */
export async function ensureCoreData() {
  // Permission
  for (const key of ALL_PERMISSIONS) {
    await db.permission.upsert({
      where: { key },
      update: { description: PERMISSION_CATALOG[key] },
      create: { key, description: PERMISSION_CATALOG[key] },
    });
  }
  const permRows = await db.permission.findMany();
  const permId = new Map(permRows.map((p) => [p.key, p.id]));

  // Role + role_permissions (disinkronkan penuh dengan katalog)
  for (const key of Object.keys(ROLE_DEFINITIONS) as RoleKey[]) {
    const def = ROLE_DEFINITIONS[key];
    const role = await db.role.upsert({
      where: { key },
      update: { name: def.name, description: def.description, scope: def.scope },
      create: { key, name: def.name, description: def.description, scope: def.scope },
    });
    const wanted = new Set(def.permissions.map((p) => permId.get(p)!));
    const existing = await db.rolePermission.findMany({ where: { roleId: role.id } });
    const existingIds = new Set(existing.map((e) => e.permissionId));
    const toAdd = [...wanted].filter((id) => !existingIds.has(id));
    const toRemove = [...existingIds].filter((id) => !wanted.has(id));
    if (toAdd.length) await db.rolePermission.createMany({ data: toAdd.map((permissionId) => ({ roleId: role.id, permissionId })) });
    if (toRemove.length) await db.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { in: toRemove } } });
  }

  // Paket langganan
  for (const p of DEFAULT_PLANS) {
    await db.subscriptionPlan.upsert({
      where: { key: p.key },
      update: { name: p.name, description: p.description, priceMonthly: p.priceMonthly, priceYearly: p.priceYearly, trialDays: p.trialDays, limits: p.limits, features: [...p.features], sortOrder: p.sortOrder },
      create: { key: p.key, name: p.name, description: p.description, priceMonthly: p.priceMonthly, priceYearly: p.priceYearly, trialDays: p.trialDays, limits: p.limits, features: [...p.features], sortOrder: p.sortOrder },
    });
  }

  // Kategori bisnis
  for (const [i, c] of DEFAULT_CATEGORIES.entries()) {
    await db.businessCategory.upsert({ where: { slug: c.slug }, update: {}, create: { ...c, sortOrder: i } });
  }

  // Pengaturan platform (tidak menimpa nilai yang sudah diubah admin)
  for (const [key, value] of Object.entries(DEFAULT_PLATFORM_SETTINGS)) {
    await db.platformSetting.upsert({ where: { key }, update: {}, create: { key, value: value as never } });
  }
}
