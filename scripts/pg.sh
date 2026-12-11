#!/usr/bin/env bash
# Dipakai backup.sh & restore.sh: jalankan alat Postgres (pg_dump, pg_restore) ke database Mastery.
#   - Postgres di container `db` (laptop, atau VPS dengan COMPOSE_PROFILES=localdb): lewat `docker compose exec`.
#   - Neon / Supabase (DATABASE_URL di .env): lewat container postgres:18 sekali pakai, tanpa memasang
#     klien Postgres di VPS. pg_dump hanya bisa membaca server versi yang sama atau lebih lama (Neon: 18).
#     DATABASE_URL_UNPOOLED (koneksi langsung, dari `neon env pull`) dipakai bila ada: pg_dump/pg_restore
#     tidak boleh lewat pooler.
# Pemakaian: source scripts/pg.sh; pg pg_dump --format=custom ...  (argumen koneksi ditambahkan otomatis)

PG_IMAGE="${PG_IMAGE:-postgres:18}"

# Nilai variabel dari .env (baris NAMA=..., tanpa komentar di belakangnya dan tanpa tanda kutip).
pg_env_file_value() {
  [[ -f .env ]] || return 0
  grep -E "^$1=" .env | tail -n1 | cut -d= -f2- | sed -E 's/[[:space:]]+#.*$//; s/^["'\'']//; s/["'\'']$//'
}

# URL database: dari environment dulu, lalu .env. Bila DATABASE_URL diberikan lewat environment
# (mis. `DATABASE_URL=... ./scripts/backup.sh`), URL itulah yang dipakai apa adanya.
pg_external_url() {
  if [[ -n "${DATABASE_URL:-}" ]]; then
    printf '%s' "${DATABASE_URL_UNPOOLED:-$DATABASE_URL}"
    return
  fi
  local url
  url="$(pg_env_file_value DATABASE_URL_UNPOOLED)"
  [[ -n "$url" ]] || url="$(pg_env_file_value DATABASE_URL)"
  printf '%s' "$url"
}

# Host dari URL postgres://user:sandi@host:port/db (kosong bila URL kosong).
pg_url_host() {
  local rest="${1#*://}"
  rest="${rest%%/*}"
  rest="${rest##*@}"
  printf '%s' "${rest%%:*}"
}

# external bila DATABASE_URL menunjuk ke server lain (Neon/Supabase); local bila kosong atau menunjuk ke
# container db sendiri (localhost/db). Dengan begitu `DATABASE_URL=<neon> ./scripts/restore.sh ...` di laptop
# memulihkan ke Neon walaupun container db lokal sedang berjalan.
pg_mode() {
  local url host
  url="$(pg_external_url)"
  host="$(pg_url_host "$url")"
  if [[ -n "$url" && ! "$host" =~ ^(localhost|127\.0\.0\.1|db)$ ]]; then
    echo external
  elif [[ -n "$(docker compose ps --status running -q db 2>/dev/null)" ]]; then
    echo local
  else
    echo "Database tidak ditemukan: container db tidak berjalan dan DATABASE_URL tidak menunjuk ke server lain." >&2
    return 1
  fi
}

# pg <alat> [argumen...]: stdin/stdout diteruskan (untuk berkas cadangan).
pg() {
  local tool="$1"
  shift
  case "$(pg_mode)" in
    local) docker compose exec -T db "$tool" -U mastery -d mastery "$@" ;;
    external) docker run --rm -i "$PG_IMAGE" "$tool" -d "$(pg_external_url)" "$@" ;;
    *) return 1 ;;
  esac
}
