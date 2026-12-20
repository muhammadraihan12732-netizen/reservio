import { ensureCoreData } from "../app/modules/auth/bootstrap.server";
import { db } from "../app/lib/db.server";

ensureCoreData()
  .then(() => console.log("[bootstrap] role, permission, paket langganan, kategori, dan pengaturan platform siap."))
  .catch((e) => {
    console.error("[bootstrap] gagal:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
