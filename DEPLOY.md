# Memasang Mastery di VPS

Mastery dipakai satu orang dan hanya bisa diakses lewat **Tailscale** (SPEC §12). Aplikasi mendengar di
`127.0.0.1:3001`, lalu `tailscale serve` membukanya sebagai HTTPS **hanya di dalam tailnet** Anda.

Yang dibutuhkan di VPS: Docker (dengan plugin `docker compose`), Tailscale, dan git.

## 1. Pasang pertama kali

```bash
sudo tailscale up                       # bila VPS belum masuk tailnet
git clone <repo> /opt/mastery && cd /opt/mastery
cp .env.example .env
```

Isi `.env` di VPS:

```bash
COMPOSE_FILE=docker-compose.prod.yml    # supaya `docker compose` & skrip cadangan memakai berkas produksi
POSTGRES_PASSWORD=<kata sandi acak, mis. dari `openssl rand -hex 24`>
AI_PROVIDER=anthropic                   # atau openai / gemini / azure-openai / openai-compatible
AI_MODEL=claude-opus-5-5                # claude-cli tidak tersedia di dalam container
AI_EFFORT=medium
ANTHROPIC_API_KEY=<API key dari Claude Console>   # atau variabel provider lain, lihat .env.example
# DATABASE_URL tidak perlu diisi: diatur oleh docker-compose.prod.yml
```

Jalankan:

```bash
docker compose up -d --build            # build image, start database & aplikasi (migrasi otomatis saat start)
docker compose logs -f app              # harus muncul "Migrasi database selesai" dan "AI aktif: …"
sudo tailscale serve --bg 3001          # buka https://<nama-vps>.<tailnet>.ts.net di tailnet saja
```

Jangan pakai `tailscale funnel` (itu membuka ke internet publik).

### Memindahkan data dari laptop

Di laptop: `./scripts/backup.sh`, salin berkas `backups/mastery-….dump` ke VPS, lalu di VPS:
`./scripts/restore.sh backups/mastery-….dump`.

## 2. Memperbarui aplikasi

```bash
cd /opt/mastery
./scripts/backup.sh                     # cadangan dulu
git pull
docker compose up -d --build            # migrasi baru diterapkan otomatis saat aplikasi start
```

Bila migrasi gagal, aplikasi berhenti (lihat `docker compose logs app`) dan data tetap seperti sebelumnya.

## 3. Cadangan rutin

`scripts/backup.sh` membuat `backups/mastery-YYYYmmdd-HHMMSS.dump` (format `pg_dump` custom, sudah termasuk
lampiran gambar karena disimpan di database), memeriksa berkasnya bisa dibaca, lalu menyimpan 14 cadangan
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
