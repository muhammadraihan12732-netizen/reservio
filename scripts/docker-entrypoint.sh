#!/bin/sh
set -e

if [ "$SKIP_MIGRATIONS" != "1" ]; then
  echo "[reservio] menjalankan migrasi database..."
  if [ -n "$(ls -A prisma/migrations 2>/dev/null | grep -v migration_lock.toml)" ]; then
    npx prisma migrate deploy
  else
    echo "[reservio] PERINGATAN: folder prisma/migrations kosong, memakai 'db push'."
    echo "[reservio] Untuk production, buat migrasi awal: npm run db:migrate -- --name init, lalu commit."
    npx prisma db push --skip-generate
  fi
  echo "[reservio] menerapkan constraint tambahan..."
  npm run db:constraints
  echo "[reservio] bootstrap data inti (role, permission, paket langganan)..."
  npm run db:bootstrap
fi

exec "$@"
