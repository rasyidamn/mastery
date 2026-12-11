# Mastery

Aplikasi web pribadi untuk belajar mandiri berbasis roadmap bersama AI tutor. Konsep dan aturannya ada di
[SPEC.md](SPEC.md). Stack dan pola kodenya mengikuti [FixLog](https://github.com/rasyidamn/fix-log).

**Status:** semua tahap SPEC §13 (1–7) selesai.
Cara memasang di VPS, cadangan, dan pemulihan: lihat [DEPLOY.md](DEPLOY.md).

**Stack:** Next.js 16 (App Router, Cache Components) · TypeScript (strict) · PostgreSQL 17 · Drizzle ORM ·
Tailwind CSS v4 + shadcn/ui · AI multi-provider (Claude API lewat `@anthropic-ai/sdk`; OpenAI, Gemini, Azure, OpenAI-compatible lewat Vercel AI SDK) · Vitest · pnpm

## Menjalankan

```bash
pnpm install
cp .env.example .env

pnpm db:up          # PostgreSQL (Docker) di localhost:5434
pnpm db:migrate     # terapkan migrasi
pnpm db:seed        # roadmap contoh "Jaringan dasar untuk IT support" (aman diulang)

pnpm dev            # http://localhost:3001
```

Isi bagian AI di `.env`:

- `AI_PROVIDER=anthropic` untuk pemakaian harian. Kredensial: jalankan `ant auth login` di server, atau isi
  `ANTHROPIC_API_KEY`. Model bawaan `claude-opus-5-5`, effort `medium` (`AI_EFFORT`).
- `AI_PROVIDER=claude-cli` untuk testing lokal memakai Claude Code yang sudah login (memakai kuota akun Claude Code).
- Provider lain (pola FixLog, lewat Vercel AI SDK): `openai`, `gemini`, `azure-openai`, dan `openai-compatible`
  untuk endpoint apa pun yang meniru API OpenAI (Ollama, LM Studio, vLLM, OpenRouter, OpenCode Go, …). Isi
  `AI_MODEL` dan variabel provider tersebut (lihat `.env.example`); aplikasi menyebut variabel yang kurang saat start.
  - `AI_EFFORT` dikirim sebagai pengaturan reasoning hanya bila diisi; kosongkan untuk model yang tidak mendukungnya.
  - Model & effort per pekerjaan (opsional): `AI_MODEL_TUTOR`, `AI_MODEL_UJI`, `AI_MODEL_REVIEW`, `AI_MODEL_CATATAN`,
    `AI_MODEL_PERANCANG` dan pasangan `AI_EFFORT_<PEKERJAAN>`. Yang kosong memakai `AI_MODEL` / `AI_EFFORT`; provider tetap satu.
    Model yang dipakai tiap pekerjaan terlihat di halaman Pemakaian.
  - Endpoint yang tidak mendukung structured output otomatis jatuh ke parse JSON dari teks.
  - Halaman Pemakaian hanya punya tarif model Claude (`lib/ai/pricing.ts`); model lain tercatat tokennya
    dan tampil "tanpa tarif" sampai tarifnya ditambahkan di tabel itu.
  - Prompt dan ketatnya penilai uji akhir disusun & diuji dengan Claude. Bila memakai model lain, coba dulu beberapa
    uji akhir dan review untuk memastikan penilaiannya tetap ketat.

Port dipilih supaya tidak bentrok dengan FixLog (PostgreSQL 5433, app 3000). Dev server bisa dibuka dari
perangkat lain lewat Tailscale (`100.x.x.x`) atau LAN.

## Script

| Perintah | Fungsi |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Development / build / produksi (port 3001) |
| `pnpm test` | Unit test logika roadmap & uji akhir, konfigurasi AI, prompt tutor (Vitest) |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm db:up` / `pnpm db:down` | Nyalakan / matikan container PostgreSQL |
| `pnpm db:generate --name=x` | Buat migrasi dari perubahan `server/db/schema.ts` |
| `pnpm db:migrate` | Terapkan migrasi |
| `pnpm db:seed` | Isi roadmap contoh |
| `pnpm roadmap:import <berkas.json>` | Impor roadmap dari terminal |
| `./scripts/backup.sh` / `./scripts/restore.sh <berkas>` | Cadangkan / pulihkan database |
| `docker compose -f docker-compose.prod.yml up -d --build` | Produksi di VPS (lihat DEPLOY.md) |

## Aturan yang sudah berjalan

- **Kunci node:** hanya prasyarat yang mengunci, fase tidak. Prasyarat terpenuhi bila statusnya *Dikuasai*
  atau *Perlu diulang*.
  - Mode **berurutan**: node terkunci sampai semua prasyaratnya terpenuhi.
  - Mode **bebas**: semua terbuka; node dengan prasyarat yang belum dikuasai diberi peringatan.
- **Ubah status manual** wajib diberi alasan; tercatat di riwayat status node (juga dijaga CHECK di database).
- **Impor/ekspor** roadmap dalam format JSON (lihat di bawah). Ekspor hanya berisi definisi roadmap, bukan progres.

- **Chat tutor (tahap 2):** tombol *Mulai belajar* di halaman node membuka sesi baru (`/node/[id]/belajar`);
  setelah pesan pertama, sesi tersimpan di `/sesi/[id]` dan bisa dilanjutkan kapan saja. Satu node boleh punya
  banyak sesi.
  - Node terkunci tidak bisa dipelajari; sesi lamanya tetap bisa dibaca.
  - Pesan pertama di node *Belum mulai* mengubahnya menjadi *Sedang dipelajari* (otomatis, tercatat di riwayat).
  - Tutor mendapat konteks node (tujuan roadmap, capaian + Bloom + kriteria + status, prasyarat) dan mengikuti
    alur SPEC §5: pertanyaan terbuka, satu potongan per balasan, petunjuk bertingkat. Tutor tidak boleh
    menyatakan capaian lulus; status hanya berubah lewat uji akhir (tahap 3).
  - Pengalaman chat dari FixLog: streaming, Stop (teks tersimpan), Buat ulang, Coba lagi, salin, lampiran gambar.
  - **Pemakaian AI** setiap jawaban dicatat di tabel `ai_usage` (token input/output/cache, biaya bila
    dilaporkan provider), ditampilkan di halaman Pemakaian.

- **Uji akhir (tahap 3):** tombol *Uji akhir* (halaman node) atau *Mulai uji akhir* (chat) membuka `/node/[id]/uji`,
  lalu `/uji/[id]`.
  - Satu soal terbuka per capaian yang belum lulus (semua bila sudah lulus semua); soal uji ulang berbeda dari
    soal sebelumnya. Jawaban tersimpan otomatis; uji bisa dibatalkan tanpa mengubah status.
  - Petunjuk boleh diminta dengan peringatan; permintaannya dicatat dan capaian itu tidak lulus pada percobaan ini.
  - Penilai adalah panggilan AI terpisah tanpa riwayat chat, ketat terhadap kriteria lulus (effort `high`).
    Aplikasi yang memutuskan (`lib/roadmap/test-rules.ts`): kosong / memakai petunjuk = tidak lulus; hasil
    terbaru berlaku; semua lulus → *Dikuasai*; pernah dikuasai lalu gagal → *Perlu diulang*; selain itu
    *Sedang dipelajari*. Soal, jawaban, petunjuk, dan umpan balik disimpan sebagai bukti.
- **Catatan per node:** blok bagian jawaban tutor di sesi, lalu tekan *Jadikan catatan*
  (`components/notes/selection-note.tsx`). AI merapikan dan mengembangkan potongan itu menjadi satu catatan berjudul,
  dikaitkan ke capaian bila cocok. Satu blok = satu catatan; bisa diedit atau dihapus di halaman node.
- **Kesalahan yang pernah dibuat:** dicatat dari uji akhir dan review, berstatus
  *aktif* atau *teratasi* (dengan bukti jawaban benar tanpa petunjuk).
- **Pembuat roadmap AI (tahap 4):** *Roadmap baru* (`/roadmap/baru` → `/perancang/[id]`).
  1. Wawancara dengan AI perancang kurikulum (tujuan, level awal, waktu, konteks, sarana praktik).
  2. *Susun kerangka*: fase, node, prasyarat (bisa direvisi lewat chat lalu *Susun ulang kerangka*).
  3. *Rinci semua node*: capaian + Bloom + kriteria lulus + latihan + waktu, per fase secara paralel; node yang
     melanggar aturan (jumlah capaian, kata kerja kabur) diminta diperbaiki sekali.
  4. *Tinjau & edit* (`/perancang/[id]/tinjau`): edit judul, urutan, prasyarat, capaian, kriteria, tambah/hapus
     fase & node. Validasinya sama dengan impor; *Aktifkan roadmap* baru bisa ditekan bila semuanya valid.
  Draf yang belum diaktifkan tampil di beranda.
- **Ingatan tutor:** catatan node, kesalahan aktif, dan catatan node prasyarat ikut dikirim ke tutor.
- **Edit roadmap aktif (tahap 5):** tombol *Edit* di halaman roadmap (`/roadmap/[id]/edit`), editor yang sama
  dengan tinjau draf. Node & capaian dicocokkan lewat id, jadi mengubah judul, key, urutan, fase, atau prasyarat
  tidak menghapus progres. Sebelum menyimpan, dampaknya ditampilkan dan harus dikonfirmasi:
  - node yang dihapus ikut menghapus sesi, uji, dan catatannya; capaian yang dihapus ikut menghapus bukti ujinya
    (catatannya tetap, menjadi catatan umum);
  - capaian *Lulus* yang pernyataan, Bloom, atau kriterianya diubah kembali *Belum*;
  - status node yang capaiannya berubah dihitung ulang (node *Belum mulai* tetap) dan dicatat di riwayat status.
- **Chat panjang (tahap 6):** bila riwayat yang belum diringkas melebihi ±80 ribu karakter, pesan lama
  diringkas AI (`lib/chat-compaction.ts`, `server/chat-memory.ts`) dan disimpan di sesi. AI menerima ringkasan
  + ±30 ribu karakter pesan terbaru utuh; tampilan chat tetap memuat semua pesan. Pembuat roadmap juga memakai
  ringkasan ini. Bila peringkasan gagal, seluruh riwayat dikirim seperti biasa.
- **Cadangan (tahap 6):** `./scripts/backup.sh` (pg_dump + rotasi 14, opsional salin lewat rclone) dan
  `./scripts/restore.sh <berkas>`. Lihat DEPLOY.md untuk cron.
- **Mengulang materi (tahap 7, `/review`):** node yang menjadi *Dikuasai* dijadwalkan review 14 hari kemudian
  (`lib/roadmap/review-rules.ts`). Saat jatuh tempo node menjadi *Perlu diulang* (dicek tiap jam dan saat beranda/
  review dibuka) dan muncul di **Review hari ini**: satu pertanyaan terbuka singkat per node, dari capaian yang
  paling lama tidak dicek, dinilai penilai terpisah.
  - Lulus → kembali *Dikuasai*, jarak review berlipat (14 → 28 → 56 … maks. 180 hari).
  - Salah atau *Saya lupa* → tetap *Perlu diulang*, kesalahan dicatat, jadwal mulai lagi dari 14 hari;
    pertanyaan baru besok (satu review per node per hari).
  - Node *Perlu diulang* yang punya capaian belum lulus diarahkan ke uji akhir, bukan review.
  - Gagal uji akhir pada node dikuasai juga membuatnya *Perlu diulang* (aturan tahap 3).
- **Catatan** (`/catatan` → `/catatan/[roadmapId]` → node): daftar roadmap, lalu node yang punya catatan per fase
  (dengan jumlah kesalahan aktif), lalu catatannya di halaman node.
- **Riwayat uji** (`/bukti`): semua uji akhir yang sudah dinilai, menuju halaman bukti `/uji/[id]`.
- **Pemakaian** (`/pemakaian`): biaya per hari (30 hari), per bulan, per kegunaan, dan per model. Biaya =
  biaya yang dilaporkan provider (Claude Code CLI) atau perkiraan dari token × tarif di `lib/ai/pricing.ts`
  (perbarui tabel itu bila tarif berubah; model tak dikenal ditampilkan "tanpa tarif").

Logika murni ada di `lib/roadmap/` (`locks.ts`, `graph.ts`, `format.ts`, `progress.ts`, `test-rules.ts`,
`outline.ts`, `editable.ts`, `review-rules.ts`), `lib/chat-compaction.ts`, dan `lib/ai/pricing.ts`, diuji di `*.test.ts`.

## Format berkas roadmap

Contoh lengkap: [data/contoh/jaringan-dasar.json](data/contoh/jaringan-dasar.json).

```jsonc
{
  "version": 1,
  "roadmap": {
    "title": "…",
    "goal": "Apa yang ingin bisa dilakukan",
    "finalOutcomes": ["…"],
    "mode": "berurutan",             // atau "bebas"
    "phases": [
      {
        "title": "…",
        "description": "…",
        "nodes": [
          {
            "key": "subnetting-cidr",      // unik; huruf kecil, angka, - dan _
            "title": "Subnetting dengan CIDR",
            "summary": "…",
            "practice": "…",
            "estimateMinutes": 180,
            "prerequisites": ["biner-ip"], // key node lain
            "outcomes": [                  // 2–5 capaian
              {
                "statement": "Menghitung jumlah host dari prefix /24 sampai /30",
                "bloom": "menerapkan",     // mengingat | memahami | menerapkan | menganalisis | mengevaluasi | mencipta
                "passCriteria": "Apa yang harus ada di jawaban yang benar"
              }
            ]
          }
        ]
      }
    ]
  }
}
```

Validasi: 2–5 capaian per node, level Bloom valid, pernyataan capaian tidak diawali kata kerja tidak terukur
(*memahami, mengetahui, mengerti, mengenal*), key unik, prasyarat merujuk key yang ada, dan prasyarat tidak berputar.
Kesalahan struktur dasar dilaporkan dulu; key ganda, prasyarat, dan siklus dicek setelah struktur valid.

## Struktur folder

```
app/                  # halaman: beranda, roadmap/[id], roadmap/impor, node/[id], node/[id]/belajar, sesi/[id],
                      #          node/[id]/uji, uji/[id], roadmap/baru, perancang/[id], perancang/[id]/tinjau,
                      #          roadmap/[id]/edit, catatan, bukti, pemakaian, review
app/api/sesi/stream/  # streaming jawaban tutor (NDJSON)
app/api/perancang/stream/  # streaming wawancara pembuat roadmap
components/chat/      # tampilan chat (porting FixLog) + header sesi & panel capaian
components/test/      # form uji akhir
components/planner/   # panel kerangka, tombol langkah pembuat roadmap
components/usage/     # grafik biaya harian
components/review/    # kartu pertanyaan review, tombol siapkan pertanyaan
components/notes/     # kartu catatan, tombol "Jadikan catatan" dari teks yang diblok
components/roadmap/   # kartu node, status, mode, ekspor/impor, dialog ubah status, editor roadmap
lib/ai/               # provider AI (Claude API / Claude Code CLI), error Indonesia, prompt tutor
components/ui/        # shadcn (disalin dari FixLog)
lib/roadmap/          # logika murni + test
server/db/            # koneksi & skema Drizzle
server/queries/       # query baca (Server Components)
server/actions/       # Server Actions (mutasi)
server/roadmap-store.ts  # operasi tulis yang dipakai actions & script
server/chat-service.ts   # aturan chat: node terkunci, mulai belajar, riwayat, ingatan tutor
server/test-service.ts   # uji akhir: susun soal, petunjuk, penilaian, perubahan status
server/notes-service.ts  # catatan dari teks jawaban tutor yang diblok
server/chat-turn.ts      # bagian bersama route streaming chat (giliran user, stream NDJSON, Stop)
server/planner-service.ts  # pembuat roadmap: kerangka, perincian, simpan draf, aktifkan
server/usage.ts          # pencatatan pemakaian AI per kegunaan (tutor, uji_*, catatan, perancang_*)
server/roadmap-edit.ts   # terapkan editan roadmap aktif (pertahankan progres, hitung ulang status)
server/chat-memory.ts    # ringkasan bergulir untuk chat panjang
server/review-service.ts # review: susun pertanyaan, nilai jawaban, jadwal
server/review-schedule.ts  # node jatuh tempo → Perlu diulang (dipakai timer & halaman)
scripts/              # seed, impor CLI
data/contoh/          # roadmap contoh
```
