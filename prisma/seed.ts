/**
 * Data demo Reservio.
 *
 * Menjalankan:  npm run db:seed        (setelah migrasi + `npm run db:constraints`)
 * Mengulang:    npm run db:reset
 *
 * - HANYA untuk development/staging. Menolak berjalan di production kecuali SEED_ALLOW_PRODUCTION=true.
 * - Kata sandi demo dibaca dari SEED_PASSWORD (default dev ada di bawah). JANGAN dipakai di server publik.
 * - Pembayaran demo memakai provider MANUAL dengan order ID berawalan "SEED-" — bukan transaksi gateway.
 * - Idempoten sebagian: bila akun admin demo sudah ada, seed berhenti agar data tidak ganda.
 */
import { DateTime } from "luxon";
import { ensureCoreData } from "../app/modules/auth/bootstrap.server";
import { db } from "../app/lib/db.server";
import { hashPassword, generateReference, randomToken } from "../app/lib/utils/crypto.server";
import { createBusiness, addHoliday } from "../app/modules/businesses/businesses.server";
import { createBranch } from "../app/modules/branches/branches.server";
import { saveService, saveServiceCategory, saveResource } from "../app/modules/services/services.server";
import { adminSetSubscription } from "../app/modules/admin/admin.server";

const TZ = "Asia/Jakarta";
const PASSWORD = process.env.SEED_PASSWORD ?? "Reservio#Demo2026";

if (process.env.NODE_ENV === "production" && process.env.SEED_ALLOW_PRODUCTION !== "true") {
  console.error("[seed] Ditolak: NODE_ENV=production. Seed hanya untuk development/staging.");
  process.exit(1);
}

// PRNG deterministik agar data demo selalu sama.
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261114);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
const chance = (p: number) => rand() < p;

type UserRec = { id: string; email: string; name: string };

async function upsertUser(email: string, fullName: string, role: "SUPER_ADMIN" | "CUSTOMER", phone?: string): Promise<UserRec> {
  const r = await db.role.findUniqueOrThrow({ where: { key: role } });
  const passwordHash = await hashPassword(PASSWORD);
  const u = await db.user.upsert({
    where: { email },
    update: {},
    create: { email, passwordHash, emailVerifiedAt: new Date(), globalRoleId: r.id, profile: { create: { fullName, phone } } },
  });
  return { id: u.id, email, name: fullName };
}

type Svc = { id: string; name: string; price: number; unit: number; durationMin: number; bufferMin: number; mode: "NONE" | "DEPOSIT" | "FULL"; depositPercent: number; seedable: boolean };
type Tenant = { businessId: string; branchId: string; staff: { id: string; userId: string }[]; services: Svc[]; ownerId: string };

const REVIEW_COMMENTS = {
  good: ["Pelayanan sangat ramah dan hasilnya memuaskan!", "Tempatnya bersih, stafnya profesional. Pasti kembali lagi.", "Booking online gampang, datang langsung dilayani tanpa antre.", "Hasil rapi sesuai harapan, harga sepadan.", "Rekomendasi banget, terima kasih!"],
  ok: ["Secara keseluruhan bagus, hanya sedikit menunggu.", "Hasil oke, tempat nyaman."],
  bad: ["Datang tepat waktu tapi harus menunggu cukup lama."],
};

async function seedBookings(t: Tenant, customers: { id: string; userId: string | null }[], density: number) {
  const now = DateTime.now().setZone(TZ);
  const starts = ["09:00", "10:30", "13:30", "15:00"];
  const seedable = t.services.filter((s) => s.seedable);
  let pendingLeft = 3;
  let count = 0;

  for (let off = -75; off <= 14; off++) {
    const day = now.plus({ days: off }).startOf("day");
    if (day.weekday === 7) continue; // Minggu libur
    for (const staff of t.staff) {
      for (const hhmm of starts) {
        if (!chance(density)) continue;
        const [h, m] = hhmm.split(":").map(Number);
        const startsAt = day.set({ hour: h, minute: m });
        const svc = pick(seedable);
        const endsAt = startsAt.plus({ minutes: svc.durationMin });
        const blockEnds = endsAt.plus({ minutes: svc.bufferMin });
        // Hindari melewati jam tutup (Sabtu tutup 15:00).
        const close = day.set({ hour: day.weekday === 6 ? 15 : 18 });
        if (blockEnds > close) continue;

        const isPast = endsAt < now;
        const cust = pick(customers);
        const total = svc.unit;
        const requiredPayment = svc.mode === "FULL" ? total : svc.mode === "DEPOSIT" ? Math.round((total * svc.depositPercent) / 100) : 0;

        let status: "COMPLETED" | "CANCELLED" | "NO_SHOW" | "CONFIRMED" | "PENDING";
        if (isPast) { const r = rand(); status = r < 0.8 ? "COMPLETED" : r < 0.92 ? "CANCELLED" : "NO_SHOW"; }
        else if (svc.mode === "FULL" && pendingLeft > 0 && off >= 0 && chance(0.25)) { status = "PENDING"; pendingLeft--; }
        else status = "CONFIRMED";

        // Pembayaran
        let paid = 0;
        const payments: { type: "FULL" | "DEPOSIT" | "BALANCE"; amount: number; at: Date; method: string }[] = [];
        const method = pick(["cash", "transfer", "qris"]);
        const created = DateTime.min(startsAt.minus({ days: 1 + Math.floor(rand() * 6) }), now.minus({ minutes: 5 }));
        if (status === "COMPLETED" || status === "NO_SHOW") {
          if (svc.mode === "DEPOSIT") {
            payments.push({ type: "DEPOSIT", amount: requiredPayment, at: created.plus({ hours: 1 }).toJSDate(), method });
            if (status === "COMPLETED") payments.push({ type: "BALANCE", amount: total - requiredPayment, at: endsAt.toJSDate(), method: "cash" });
          } else if (svc.mode === "FULL") payments.push({ type: "FULL", amount: total, at: created.plus({ hours: 1 }).toJSDate(), method });
          else if (status === "COMPLETED") payments.push({ type: "FULL", amount: total, at: endsAt.toJSDate(), method: "cash" }); // dibayar di tempat
        } else if (status === "CONFIRMED") {
          if (svc.mode === "DEPOSIT") payments.push({ type: "DEPOSIT", amount: requiredPayment, at: created.plus({ hours: 1 }).toJSDate(), method });
          else if (svc.mode === "FULL") payments.push({ type: "FULL", amount: total, at: created.plus({ hours: 1 }).toJSDate(), method });
        }
        paid = payments.reduce((a, p) => a + p.amount, 0);
        const paymentStatus = paid === 0 ? (svc.mode === "NONE" ? "NOT_REQUIRED" : "UNPAID") : paid >= total ? "PAID" : "PARTIALLY_PAID";

        const reference = generateReference();
        const booking = await db.booking.create({
          data: {
            reference, qrToken: randomToken(18), businessId: t.businessId, branchId: t.branchId, customerId: cust.id, userId: cust.userId, staffId: staff.id,
            source: cust.userId ? "ONLINE" : "MANUAL", status, paymentStatus,
            startsAt: startsAt.toJSDate(), endsAt: endsAt.toJSDate(), bufferMin: svc.bufferMin, blockEndsAt: blockEnds.toJSDate(), partySize: 1, exclusive: true,
            subtotalAmount: total, discountAmount: 0, totalAmount: total, requiredPayment, paidAmount: paid,
            expiresAt: status === "PENDING" ? now.plus({ minutes: 20 + Math.floor(rand() * 20) }).toJSDate() : null,
            completedAt: status === "COMPLETED" ? endsAt.toJSDate() : null,
            checkedInAt: status === "COMPLETED" ? startsAt.toJSDate() : null,
            cancelledAt: status === "CANCELLED" ? created.plus({ hours: 5 }).toJSDate() : null,
            cancelReason: status === "CANCELLED" ? pick(["Ada keperluan mendadak", "Jadwal bentrok", "Berubah pikiran"]) : null,
            timezone: TZ, createdAt: created.toJSDate(),
            items: { create: { serviceId: svc.id, name: svc.name, unitPrice: svc.unit, quantity: 1, durationMin: svc.durationMin } },
            history: {
              create: [
                { fromStatus: null, toStatus: "PENDING", createdAt: created.toJSDate() },
                ...(status !== "PENDING" && status !== "CANCELLED" ? [{ fromStatus: "PENDING" as const, toStatus: "CONFIRMED" as const, createdAt: created.plus({ hours: 1 }).toJSDate() }] : []),
                ...(status === "COMPLETED" ? [{ fromStatus: "CONFIRMED" as const, toStatus: "COMPLETED" as const, createdAt: endsAt.toJSDate() }] : []),
                ...(status === "NO_SHOW" ? [{ fromStatus: "CONFIRMED" as const, toStatus: "NO_SHOW" as const, createdAt: startsAt.plus({ minutes: 20 }).toJSDate() }] : []),
                ...(status === "CANCELLED" ? [{ fromStatus: "PENDING" as const, toStatus: "CANCELLED" as const, createdAt: created.plus({ hours: 5 }).toJSDate() }] : []),
              ],
            },
          },
        });
        for (const p of payments) {
          await db.payment.create({
            data: {
              businessId: t.businessId, bookingId: booking.id, type: p.type, provider: "MANUAL", status: "PAID", amount: p.amount, method: p.method,
              providerOrderId: `SEED-${reference}-${p.type}`, idempotencyKey: `seed:${reference}:${p.type}`, paidAt: p.at, createdAt: p.at,
            },
          });
        }

        // Ulasan untuk sebagian booking selesai milik pengguna terdaftar
        if (status === "COMPLETED" && cust.userId && chance(0.6)) {
          const r = rand();
          const rating = r < 0.55 ? 5 : r < 0.82 ? 4 : r < 0.92 ? 3 : r < 0.97 ? 2 : 1;
          const comment = rating >= 4 ? pick(REVIEW_COMMENTS.good) : rating === 3 ? pick(REVIEW_COMMENTS.ok) : pick(REVIEW_COMMENTS.bad);
          const at = endsAt.plus({ hours: 3 }).toJSDate();
          await db.review.create({
            data: {
              bookingId: booking.id, businessId: t.businessId, userId: cust.userId, rating, comment, createdAt: at,
              ...(rating >= 4 && chance(0.4) ? { response: "Terima kasih atas ulasannya, kami tunggu kunjungan berikutnya! 🙏", respondedAt: endsAt.plus({ hours: 8 }).toJSDate() } : {}),
            },
          });
        }
        count++;
      }
    }
  }
  return count;
}

async function finalizeStats(businessId: string) {
  const bookings = await db.booking.groupBy({ by: ["customerId", "status"], where: { businessId }, _count: true, _sum: { paidAmount: true }, _max: { startsAt: true } });
  const byCustomer = new Map<string, { total: number; completed: number; cancelled: number; noShow: number; spent: number; last: Date | null }>();
  for (const g of bookings) {
    const c = byCustomer.get(g.customerId) ?? { total: 0, completed: 0, cancelled: 0, noShow: 0, spent: 0, last: null };
    c.total += g._count;
    if (g.status === "COMPLETED") c.completed += g._count;
    if (g.status === "CANCELLED") c.cancelled += g._count;
    if (g.status === "NO_SHOW") c.noShow += g._count;
    c.spent += g._sum.paidAmount ?? 0;
    if (g._max.startsAt && (!c.last || g._max.startsAt > c.last)) c.last = g._max.startsAt;
    byCustomer.set(g.customerId, c);
  }
  for (const [id, c] of byCustomer) {
    await db.customer.update({ where: { id }, data: { totalBookings: c.total, completedBookings: c.completed, cancelledBookings: c.cancelled, noShowCount: c.noShow, totalSpent: c.spent, lastBookingAt: c.last, loyaltyPoints: Math.floor(c.spent / 10_000) } });
  }
  const agg = await db.review.aggregate({ where: { businessId, status: "PUBLISHED" }, _avg: { rating: true }, _count: true });
  await db.business.update({ where: { id: businessId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count } });
}

async function addStaff(businessId: string, branchId: string, serviceIds: string[], fullName: string, email: string, title: string, color: string) {
  const [u, role] = await Promise.all([upsertUser(email, fullName, "CUSTOMER"), db.role.findUniqueOrThrow({ where: { key: "STAFF" } })]);
  await db.userBusinessMembership.upsert({ where: { userId_businessId: { userId: u.id, businessId } }, update: {}, create: { userId: u.id, businessId, roleId: role.id } });
  const sp = await db.staffProfile.upsert({
    where: { userId_businessId: { userId: u.id, businessId } }, update: {},
    create: { userId: u.id, businessId, branchId, title, color, services: { create: serviceIds.map((serviceId) => ({ serviceId })) } },
  });
  await scheduleFor(sp.id);
  return { id: sp.id, userId: u.id };
}

async function scheduleFor(staffId: string) {
  await db.staffSchedule.deleteMany({ where: { staffId } });
  await db.staffSchedule.createMany({ data: [1, 2, 3, 4, 5, 6].map((d) => ({ staffId, dayOfWeek: d, startTime: "09:00", endTime: d === 6 ? "15:00" : "17:30", breakStart: d === 6 ? null : "12:00", breakEnd: d === 6 ? null : "13:00" })) });
}

async function seedTenant(opts: {
  owner: UserRec; admin: UserRec; name: string; categorySlug: string; description: string; phone: string; email: string; city: string; address: string;
  services: { name: string; description: string; price: number; discountPrice?: number; durationMin: number; bufferMin: number; mode: "NONE" | "DEPOSIT" | "FULL"; categoryName: string; resourceType?: string }[];
  staff: { name: string; email: string; title: string; color: string }[];
  density: number; customers: { id: string; userId: string | null; name?: string }[];
}) {
  const category = await db.businessCategory.findUnique({ where: { slug: opts.categorySlug } });
  const biz = await createBusiness(opts.owner.id, { name: opts.name, categoryId: category?.id, description: opts.description, phone: opts.phone, email: opts.email, city: opts.city, address: opts.address, timezone: TZ });
  await adminSetSubscription(opts.admin.id, biz.id, "PRO", 365);
  const branch = await db.businessBranch.findFirstOrThrow({ where: { businessId: biz.id, isMain: true } });

  const catIds = new Map<string, string>();
  for (const name of new Set(opts.services.map((s) => s.categoryName))) {
    await saveServiceCategory(biz.id, opts.owner.id, { name });
  }
  for (const c of await db.serviceCategory.findMany({ where: { businessId: biz.id } })) catIds.set(c.name, c.id);

  const services: Svc[] = [];
  for (const s of opts.services) {
    const id = await saveService(biz.id, opts.owner.id, {
      name: s.name, description: s.description, categoryId: catIds.get(s.categoryName), price: s.price, discountPrice: s.discountPrice, durationMin: s.durationMin, bufferMin: s.bufferMin,
      capacity: 1, maxPartySize: 1, requiresStaff: true, resourceType: s.resourceType, paymentMode: s.mode, depositType: "PERCENT", depositValue: s.mode === "DEPOSIT" ? 30 : 0, isActive: true, branchIds: [branch.id],
    });
    services.push({ id, name: s.name, price: s.price, unit: s.discountPrice ?? s.price, durationMin: s.durationMin, bufferMin: s.bufferMin, mode: s.mode, depositPercent: 30, seedable: !s.resourceType });
  }
  if (opts.services.some((s) => s.resourceType)) {
    await saveResource(biz.id, opts.owner.id, { branchId: branch.id, name: "Ruang Privat 1", type: "room", capacity: 1, isActive: true });
    await saveResource(biz.id, opts.owner.id, { branchId: branch.id, name: "Ruang Privat 2", type: "room", capacity: 1, isActive: true });
  }

  const staff = [];
  for (const s of opts.staff) staff.push(await addStaff(biz.id, branch.id, services.map((x) => x.id), s.name, s.email, s.title, s.color));

  // Pelanggan (CRM) milik bisnis ini
  const customers: { id: string; userId: string | null }[] = [];
  for (const c of opts.customers) {
    const u = c.userId ? await db.user.findUniqueOrThrow({ where: { id: c.userId }, include: { profile: true } }) : null;
    const row = await db.customer.create({ data: { businessId: biz.id, userId: c.userId, name: u?.profile?.fullName ?? c.name ?? `Pelanggan ${customers.length + 1}`, email: u?.email, phone: u?.profile?.phone ?? (u ? undefined : `0857${Math.floor(10000000 + rand() * 89999999)}`), tags: u ? [] : ["walk-in"] } });
    customers.push({ id: row.id, userId: c.userId });
  }

  const n = await seedBookings({ businessId: biz.id, branchId: branch.id, staff, services, ownerId: opts.owner.id }, customers, opts.density);

  await db.coupon.createMany({ data: [
    { businessId: biz.id, code: "WELCOME10", description: "Diskon 10% pelanggan baru", type: "PERCENT", value: 10, maxDiscount: 30000, minAmount: 50000, perUserLimit: 1 },
    { businessId: biz.id, code: "HEMAT25K", description: "Potongan Rp 25.000", type: "FIXED", value: 25000, minAmount: 150000, maxRedemptions: 100, perUserLimit: 2, validUntil: DateTime.now().plus({ days: 60 }).toJSDate() },
    { businessId: biz.id, code: "RAMADAN", description: "Promo musiman (sudah berakhir)", type: "PERCENT", value: 15, validUntil: DateTime.now().minus({ days: 30 }).toJSDate(), isActive: false },
  ] });
  await addHoliday(biz.id, opts.owner.id, TZ, { date: DateTime.now().setZone(TZ).plus({ days: 20 }).toISODate()!, reason: "Libur contoh (acara internal)" });

  await finalizeStats(biz.id);
  return { biz, branch, bookings: n, staff, customers };
}

async function main() {
  await ensureCoreData();

  const existing = await db.user.findUnique({ where: { email: "admin@reservio.test" } });
  if (existing) {
    console.log("[seed] Data demo sudah ada (admin@reservio.test). Gunakan `npm run db:reset` untuk mengulang dari awal.");
    return;
  }

  console.log("[seed] Membuat pengguna…");
  const admin = await upsertUser("admin@reservio.test", "Super Admin Reservio", "SUPER_ADMIN", "081200000001");
  const owner1 = await upsertUser("owner@reservio.test", "Raisa Pratama", "CUSTOMER", "081200000002");
  const owner2 = await upsertUser("owner2@reservio.test", "Dimas Kurniawan", "CUSTOMER", "081200000003");
  const custNames = ["Alya Putri", "Budi Santoso", "Citra Lestari", "Dewi Anggraini", "Eko Prasetyo", "Fitri Handayani"];
  const custUsers: UserRec[] = [];
  for (let i = 0; i < custNames.length; i++) custUsers.push(await upsertUser(`customer${i + 1}@reservio.test`, custNames[i]!, "CUSTOMER", `08130000000${i + 1}`));
  const walkIns = ["Gita Permata", "Hendra Gunawan", "Intan Maulida", "Joko Susilo"];
  const customerSet = [...custUsers.map((u) => ({ id: u.id, userId: u.id as string | null })), ...walkIns.map((name) => ({ id: "", userId: null as string | null, name }))];

  console.log("[seed] Membuat bisnis demo 1 (Salon)…");
  const a = await seedTenant({
    owner: owner1, admin, name: "Aurora Beauty Studio", categorySlug: "salon-kecantikan", city: "Sidoarjo", address: "Jl. Raya Buduran No. 12, Buduran", phone: "081200000002", email: "halo@aurora.test",
    description: "Salon & perawatan kecantikan dengan terapis berpengalaman. Nyaman, bersih, dan ramah — reservasi online tanpa antre.",
    services: [
      { name: "Potong Rambut & Styling", description: "Konsultasi gaya, potong, dan styling.", price: 85000, durationMin: 45, bufferMin: 5, mode: "NONE", categoryName: "Rambut" },
      { name: "Hair Coloring", description: "Pewarnaan rambut penuh dengan produk bebas amonia.", price: 350000, discountPrice: 299000, durationMin: 75, bufferMin: 10, mode: "DEPOSIT", categoryName: "Rambut" },
      { name: "Creambath & Pijat Kepala", description: "Perawatan kulit kepala dan rambut.", price: 120000, durationMin: 60, bufferMin: 5, mode: "FULL", categoryName: "Rambut" },
      { name: "Facial Brightening", description: "Pembersihan wajah dan masker pencerah.", price: 175000, durationMin: 60, bufferMin: 10, mode: "FULL", categoryName: "Perawatan Wajah" },
      { name: "Manicure & Pedicure", description: "Perawatan kuku tangan dan kaki.", price: 140000, durationMin: 75, bufferMin: 5, mode: "NONE", categoryName: "Kuku" },
      { name: "Hair Spa (Ruang Privat)", description: "Hair spa premium di ruang privat.", price: 220000, durationMin: 90, bufferMin: 10, mode: "DEPOSIT", categoryName: "Rambut", resourceType: "room" },
    ],
    staff: [
      { name: "Nadia Safitri", email: "staff1@reservio.test", title: "Hair Stylist", color: "#a855f7" },
      { name: "Rangga Wijaya", email: "staff2@reservio.test", title: "Colorist", color: "#6366f1" },
      { name: "Salsa Maharani", email: "staff3@reservio.test", title: "Beauty Therapist", color: "#ec4899" },
    ],
    density: 0.5, customers: customerSet,
  });
  console.log("[seed] Membuat bisnis demo 2 (Barbershop)…");
  const b = await seedTenant({
    owner: owner2, admin, name: "Kings Barbershop", categorySlug: "barbershop", city: "Surabaya", address: "Jl. Raya Darmo No. 88, Wonokromo", phone: "081200000003", email: "halo@kings.test",
    description: "Barbershop modern: potong klasik, fade, dan perawatan jenggot.",
    services: [
      { name: "Haircut Classic", description: "Potong rambut + cuci + styling.", price: 60000, durationMin: 30, bufferMin: 5, mode: "NONE", categoryName: "Potong" },
      { name: "Fade & Beard Trim", description: "Skin fade dan perapian jenggot.", price: 90000, durationMin: 45, bufferMin: 5, mode: "FULL", categoryName: "Potong" },
      { name: "Hair Tattoo / Design", description: "Desain garis pada rambut.", price: 40000, durationMin: 30, bufferMin: 0, mode: "NONE", categoryName: "Potong" },
    ],
    staff: [{ name: "Fajar Nugraha", email: "barber1@reservio.test", title: "Head Barber", color: "#22c55e" }, { name: "Gilang Ramadhan", email: "barber2@reservio.test", title: "Barber", color: "#f59e0b" }],
    density: 0.4, customers: [...custUsers.slice(0, 4).map((u) => ({ id: u.id, userId: u.id as string | null }))],
  });

  // Satu ulasan dilaporkan agar antrean moderasi admin tidak kosong.
  const target = await db.review.findFirst({ where: { businessId: a.biz.id, rating: { lte: 3 } }, orderBy: { createdAt: "desc" } });
  if (target) await db.review.update({ where: { id: target.id }, data: { reportedAt: new Date(), reportReason: "Ulasan tidak sesuai kenyataan — pelanggan ini tidak datang pada tanggal tersebut." } });

  // Notifikasi contoh untuk pemilik
  await db.notification.createMany({ data: [
    { userId: owner1.id, businessId: a.biz.id, type: "booking.created", title: "Booking baru", body: "Ada booking baru yang menunggu pembayaran.", link: "/business/bookings" },
    { userId: owner1.id, businessId: a.biz.id, type: "review.created", title: "Ulasan baru", body: "Pelanggan memberi ulasan untuk layanan Anda.", link: "/business/reviews" },
  ] });

  console.log("\n[seed] Selesai.\n");
  console.table([
    { peran: "Super Admin", email: admin.email, area: "/admin" },
    { peran: "Pemilik Aurora Beauty Studio", email: owner1.email, area: "/business" },
    { peran: "Pemilik Kings Barbershop", email: owner2.email, area: "/business" },
    { peran: "Staf Aurora", email: "staff1@reservio.test", area: "/business (terbatas)" },
    { peran: "Pelanggan", email: "customer1@reservio.test", area: "/account" },
  ]);
  console.log(`Kata sandi semua akun demo: ${process.env.SEED_PASSWORD ? "(dari SEED_PASSWORD)" : PASSWORD}`);
  console.log(`Booking dibuat — Aurora: ${a.bookings}, Kings: ${b.bookings}. Halaman publik: /booking/${a.biz.slug}, /booking/${b.biz.slug}`);
}

main()
  .catch((e) => {
    console.error("[seed] gagal:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
