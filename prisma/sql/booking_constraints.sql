-- Constraint tambahan yang tidak bisa dinyatakan di schema.prisma.
-- File ini IDEMPOTEN: aman dijalankan berulang kali (npm run db:constraints).
-- Dijalankan setelah `prisma migrate deploy`.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1) Anti double-booking tingkat database:
--    satu staff tidak boleh punya dua booking aktif eksklusif yang waktunya tumpang tindih.
--    Blok waktu = [startsAt, blockEndsAt) di mana blockEndsAt = endsAt + buffer.
--    Kolom DateTime Prisma bertipe `timestamp(3)` (tanpa zona, berisi UTC) sehingga memakai tsrange
--    (tstzrange tidak IMMUTABLE untuk tipe ini dan akan ditolak PostgreSQL).
--    Booking PENDING yang sudah kedaluwarsa tetap tercatat sampai disapu job, jadi job expire
--    harus berjalan (dan availability sudah mengabaikannya secara logika).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_no_staff_overlap'
  ) THEN
    ALTER TABLE "bookings"
      ADD CONSTRAINT "bookings_no_staff_overlap"
      EXCLUDE USING gist (
        "staffId" WITH =,
        tsrange("startsAt", "blockEndsAt", '[)') WITH &&
      )
      WHERE ("staffId" IS NOT NULL AND "exclusive" = true AND "status" IN ('PENDING','CONFIRMED','CHECKED_IN'));
  END IF;
END $$;

-- 2) Integritas data dasar
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_time_order') THEN
    ALTER TABLE "bookings" ADD CONSTRAINT "bookings_time_order" CHECK ("endsAt" > "startsAt" AND "blockEndsAt" >= "endsAt");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_amounts_nonnegative') THEN
    ALTER TABLE "bookings" ADD CONSTRAINT "bookings_amounts_nonnegative"
      CHECK ("subtotalAmount" >= 0 AND "discountAmount" >= 0 AND "totalAmount" >= 0
             AND "paidAmount" >= 0 AND "refundedAmount" >= 0 AND "requiredPayment" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_rating_range') THEN
    ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_amount_positive') THEN
    ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount" > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'services_price_nonnegative') THEN
    ALTER TABLE "services" ADD CONSTRAINT "services_price_nonnegative"
      CHECK ("price" >= 0 AND ("discountPrice" IS NULL OR ("discountPrice" >= 0 AND "discountPrice" <= "price")) AND "durationMin" > 0);
  END IF;
END $$;
