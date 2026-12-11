#!/usr/bin/env bash
# Cadangan database Mastery (termasuk lampiran gambar, karena tersimpan di database).
#   ./scripts/backup.sh            → backups/mastery-YYYYmmdd-HHMMSS.dump
# Variabel opsional:
#   BACKUP_DIR=backups             folder tujuan
#   BACKUP_KEEP=14                 jumlah cadangan yang disimpan (yang lebih lama dihapus)
#   BACKUP_REMOTE=remote:mastery   salin juga ke penyimpanan lain lewat rclone (disarankan)
#   COMPOSE_FILE=docker-compose.prod.yml   di VPS (boleh juga ditulis di .env)
# Bekerja untuk Postgres di container `db` maupun Neon/Supabase (DATABASE_URL), lihat scripts/pg.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/pg.sh
echo "[$(date -Is)] database: $(pg_mode)"

dir="${BACKUP_DIR:-backups}"
keep="${BACKUP_KEEP:-14}"
mkdir -p "$dir"
file="$dir/mastery-$(date +%Y%m%d-%H%M%S).dump"
tmp="$file.partial"

# --no-acl: hak akses bawaan layanan (Neon/Supabase) tidak ikut, supaya bisa dipulihkan di mana saja.
pg pg_dump --format=custom --no-owner --no-acl >"$tmp"
# Pastikan berkasnya bisa dibaca kembali sebelum dianggap berhasil.
docker run --rm -i "$PG_IMAGE" pg_restore --list >/dev/null <"$tmp"
mv "$tmp" "$file"
echo "[$(date -Is)] cadangan dibuat: $file ($(du -h "$file" | cut -f1))"

# Rotasi: simpan $keep cadangan terbaru.
ls -1t "$dir"/mastery-*.dump | tail -n +"$((keep + 1))" | while read -r old; do
  rm -f -- "$old"
  echo "[$(date -Is)] dihapus (rotasi): $old"
done

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  rclone copy "$file" "$BACKUP_REMOTE"
  echo "[$(date -Is)] disalin ke $BACKUP_REMOTE"
fi
