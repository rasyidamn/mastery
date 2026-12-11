# Memasang Mastery di VPS

Mastery dipakai satu orang dan hanya bisa diakses lewat **Tailscale** (SPEC §12). Aplikasi mendengar di
`127.0.0.1:3001`, lalu `tailscale serve` membukanya sebagai HTTPS **hanya di dalam tailnet** Anda.

Yang dibutuhkan di VPS: Docker (dengan plugin `docker compose`), Tailscale, dan git. RAM 1 GB cukup, dengan dua
syarat: image **tidak dibangun di VPS** (`next build` butuh 1,5–2 GB lebih) dan VPS punya **swap**.

Perkiraan RAM saat berjalan: sistem + Docker + Tailscale ±300 MB, aplikasi ±150–250 MB (heap dibatasi 384 MB),
Postgres lokal ±60–100 MB (disetel hemat di `docker-compose.prod.yml`).

## 1. Pasang pertama kali

### a. Swap (sekali saja)

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf && sudo sysctl --system
```

### b. Image aplikasi

Image dibangun oleh GitHub Actions (`.github/workflows/image.yml`) setiap push ke `main`, lalu disimpan di
`ghcr.io/rasyidamn/mastery`. Bila repositori privat, login sekali di VPS dengan token GitHub
(*classic*, izin `read:packages` saja):

```bash
echo <token> | docker login ghcr.io -u rasyidamn --password-stdin
```

Tanpa GitHub Actions, bangun di laptop lalu kirim langsung ke VPS:

```bash
docker build --platform linux/amd64 -t ghcr.io/rasyidamn/mastery:latest .
docker save ghcr.io/rasyidamn/mastery:latest | gzip | ssh <vps> 'gunzip | docker load'
```

### c. Konfigurasi

```bash
sudo tailscale up                       # bila VPS belum masuk tailnet
git clone <repo> /opt/mastery && cd /opt/mastery
cp .env.example .env
```

Isi `.env` di VPS. Bagian AI (contoh OpenCode Go; lihat `.env.example` untuk provider lain):

```bash
COMPOSE_FILE=docker-compose.prod.yml    # supaya `docker compose` & skrip cadangan memakai berkas produksi
AI_PROVIDER=openai-compatible           # claude-cli tidak tersedia di dalam container
OPENAI_COMPATIBLE_BASE_URL=https://opencode.ai/inference/go/openai/v1
OPENAI_COMPATIBLE_API_KEY=<API key>
OPENAI_COMPATIBLE_SESSION_HEADER=x-opencode-session
AI_MODEL=glm-5.3
AI_EFFORT=high
# Model per pekerjaan (opsional): AI_MODEL_TUTOR, AI_MODEL_UJI, AI_MODEL_REVIEW, AI_MODEL_CATATAN, AI_MODEL_PERANCANG
```

Lalu **pilih database**:

- **Postgres di VPS ini** (paling cepat; cocok bila VPS jauh dari region Neon/Supabase):

  ```bash
  COMPOSE_PROFILES=localdb
  POSTGRES_PASSWORD=<kata sandi acak, mis. dari `openssl rand -hex 24`>
  # DATABASE_URL jangan diisi: diatur oleh docker-compose.prod.yml
  ```

- **Neon / Supabase** (RAM VPS lebih lega, backup diurus layanan). Pilih region terdekat dengan VPS
  (mis. Singapura `ap-southeast-1`): setiap halaman menjalankan beberapa query berurutan, jadi jarak terasa.

  Neon: salin dua baris dari `.env` laptop (hasil `neon env pull`) ke `.env` VPS. `DATABASE_URL` lewat pooler
  untuk aplikasi; `DATABASE_URL_UNPOOLED` (koneksi langsung) otomatis dipakai untuk migrasi dan
  `scripts/backup.sh` / `restore.sh`:

  ```bash
  DATABASE_URL="postgresql://...-pooler....neon.tech/neondb?channel_binding=require&sslmode=require"
  DATABASE_URL_UNPOOLED="postgresql://....neon.tech/neondb?channel_binding=require&sslmode=require"
  # COMPOSE_PROFILES dan POSTGRES_PASSWORD tidak diisi
  ```

  Supabase: `DATABASE_URL=postgres://...?sslmode=require` dari *Direct connection* atau *Session pooler*
  (port 5432), bukan pooler transaksi port 6543.

  Paket gratis keduanya ±0,5 GB; lampiran gambar chat tersimpan di database, jadi pantau ukurannya. Neon gratis
  "tidur" setelah beberapa menit tanpa pemakaian (klik pertama sesudahnya lebih lambat); Supabase gratis dijeda
  bila sepekan tidak dipakai.

### d. Jalankan

```bash
docker compose pull                     # unduh image terbaru
docker compose up -d                    # start (migrasi database otomatis saat aplikasi start)
docker compose logs -f app              # harus muncul "Migrasi database selesai" dan "AI aktif: …"
sudo tailscale serve --bg 3001          # buka https://<nama-vps>.<tailnet>.ts.net di tailnet saja
```

Jangan pakai `tailscale funnel` (itu membuka ke internet publik).

### Memindahkan data

Dari laptop (atau dari Postgres lokal VPS) ke database lain: buat cadangan di sumber dengan
`./scripts/backup.sh`, salin berkas `backups/mastery-….dump` ke tujuan, atur `.env` tujuan (lihat **pilih
database**), jalankan `docker compose up -d`, lalu `./scripts/restore.sh backups/mastery-….dump`.

## 2. Memperbarui aplikasi

Push ke `main`, tunggu workflow **Image produksi** selesai di tab Actions GitHub, lalu di VPS:

```bash
cd /opt/mastery
./scripts/backup.sh                     # cadangan dulu
git pull                                # berkas compose & skrip terbaru
docker compose pull && docker compose up -d   # migrasi baru diterapkan otomatis saat aplikasi start
docker image prune -f                   # buang image lama (disk VPS kecil)
```

Bila migrasi gagal, aplikasi berhenti (lihat `docker compose logs app`) dan data tetap seperti sebelumnya.
Untuk kembali ke versi sebelumnya: `MASTERY_IMAGE=ghcr.io/rasyidamn/mastery:<sha commit> docker compose up -d`.

## 3. Cadangan rutin

`scripts/backup.sh` membuat `backups/mastery-YYYYmmdd-HHMMSS.dump` (format `pg_dump` custom, sudah termasuk
lampiran gambar karena disimpan di database). Skrip ini bekerja untuk Postgres lokal maupun Neon/Supabase
(`DATABASE_URL`), lewat container `postgres:17` sekali pakai, jadi VPS tidak perlu klien Postgres, memeriksa berkasnya bisa dibaca, lalu menyimpan 14 cadangan
terbaru (`BACKUP_KEEP`).

Pasang di cron (`crontab -e`), setiap hari pukul 02.15:

```cron
15 2 * * * cd /opt/mastery && ./scripts/backup.sh >> backups/backup.log 2>&1
```

Cadangan yang hanya ada di VPS ikut hilang bila VPS rusak. Salin juga ke tempat lain, misalnya dengan
[rclone](https://rclone.org) (`rclone config` sekali, lalu):

```cron
15 2 * * * cd /opt/mastery && BACKUP_REMOTE=gdrive:mastery-backup ./scripts/backup.sh >> backups/backup.log 2>&1
```

Periksa sesekali: `tail backups/backup.log`.

## 4. Memulihkan

```bash
./scripts/restore.sh backups/mastery-20261210-021500.dump
```

Skrip meminta konfirmasi, membuat cadangan kondisi saat ini dulu, lalu mengganti seluruh isi database dalam
satu transaksi.

## Catatan

- `openai-compatible` ke server model di VPS yang sama (mis. Ollama di host): dari dalam container pakai
  `http://host.docker.internal:11434/v1` dan tambahkan `extra_hosts: ["host.docker.internal:host-gateway"]`
  pada service `app`.
- Jawaban AI dialirkan (streaming). `tailscale serve` meneruskannya langsung; bila memakai nginx, matikan
  buffering (`proxy_buffering off;`). Route chat sudah mengirim `X-Accel-Buffering: no`.
- Pemakaian & perkiraan biaya bisa dilihat di halaman **Pemakaian**.
- Log aplikasi: `docker compose logs -f app`. Restart: `docker compose restart app`.
