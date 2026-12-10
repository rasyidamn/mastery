#!/usr/bin/env bash
# Pulihkan database dari cadangan. SEMUA data saat ini diganti isi cadangan.
#   ./scripts/restore.sh backups/mastery-20261210-021500.dump
set -euo pipefail
cd "$(dirname "$0")/.."

file="${1:?pakai: ./scripts/restore.sh <berkas.dump>}"
[[ -f "$file" ]] || { echo "Berkas tidak ditemukan: $file" >&2; exit 1; }

echo "Database Mastery akan DIGANTI dengan isi $file."
read -r -p "Ketik 'pulihkan' untuk melanjutkan: " answer
[[ "$answer" == "pulihkan" ]] || { echo "Dibatalkan."; exit 1; }

# Cadangkan kondisi sekarang dulu, untuk berjaga-jaga.
BACKUP_KEEP=1000 ./scripts/backup.sh

docker compose exec -T db pg_restore -U mastery -d mastery --clean --if-exists --no-owner --single-transaction <"$file"
echo "Selesai. Muat ulang aplikasi di browser."
