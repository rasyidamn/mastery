#!/usr/bin/env bash
# Pulihkan database dari cadangan. SEMUA data saat ini diganti isi cadangan.
#   ./scripts/restore.sh backups/mastery-20261210-021500.dump
# Bekerja untuk Postgres di container `db` maupun Neon/Supabase (DATABASE_URL), lihat scripts/pg.sh.
# Untuk memindahkan data ke Neon/Supabase: isi DATABASE_URL baru di .env, matikan profil localdb, lalu pulihkan.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/pg.sh

file="${1:?pakai: ./scripts/restore.sh <berkas.dump>}"
[[ -f "$file" ]] || { echo "Berkas tidak ditemukan: $file" >&2; exit 1; }

mode="$(pg_mode)"
echo "Database Mastery ($mode) akan DIGANTI dengan isi $file."
read -r -p "Ketik 'pulihkan' untuk melanjutkan: " answer
[[ "$answer" == "pulihkan" ]] || { echo "Dibatalkan."; exit 1; }

# Cadangkan kondisi sekarang dulu, untuk berjaga-jaga.
BACKUP_KEEP=1000 ./scripts/backup.sh

pg pg_restore --clean --if-exists --no-owner --no-acl --single-transaction <"$file"
echo "Selesai. Muat ulang aplikasi di browser."
