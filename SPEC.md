# Konsep Aplikasi Web Belajar Berbasis Roadmap + AI Tutor

> Dokumen ini hanya menjelaskan **konsep dan aturan aplikasi**, bukan cara teknis membuatnya.
> Pilihan teknis (bahasa pemrograman, database, struktur kode) diserahkan ke tahap pengembangan,
> selama mengikuti batasan di bagian 12.

---

## 1. Gambaran umum

Aplikasi web **pribadi** untuk belajar mandiri bersama AI tutor. Bedanya dengan chat AI biasa:

- Belajar selalu **berpedoman pada roadmap**, bukan obrolan lepas.
- Seluruh proses belajar (materi, cek pemahaman, latihan, uji akhir) terjadi **di dalam chat**.
- Hasil belajar terlihat nyata dalam dua bentuk:
  1. **Perubahan status** di roadmap.
  2. **Catatan per node/materi**, bukan satu catatan besar.

---

## 2. Prinsip belajar yang dipakai

| Prinsip | Penerapan di aplikasi |
|---|---|
| **Mastery learning** | Materi dianggap selesai hanya jika pelajar lulus uji pemahaman, bukan dari banyaknya sesi. |
| **Backward design** | Roadmap disusun dari capaian akhir → bukti kelulusan → baru materi dan latihan. |
| **Taksonomi Bloom (revisi)** | Setiap capaian memakai kata kerja yang bisa diukur (menghitung, menjelaskan, mengonfigurasi, mendiagnosis), bukan "memahami" atau "mengetahui". |
| **Constructive alignment** | Capaian, materi, latihan, dan uji harus saling sejajar. |
| **Beban kognitif** | Materi dipecah kecil-kecil; satu ide besar per node. |
| **Pertanyaan terbuka** | Uji pemahaman selalu dijawab dengan kata-kata sendiri. **Tidak ada pilihan ganda.** |

---

## 3. Roadmap

### 3.1 Struktur

```
Roadmap (tujuan akhir + capaian akhir)
 └─ Fase (kelompok besar, berurutan)
     └─ Node (satu materi kecil)
         ├─ Prasyarat (node lain yang sebaiknya dikuasai dulu)
         ├─ Capaian belajar (2–5 per node)
         │    ├─ pernyataan capaian (kata kerja terukur)
         │    ├─ level Bloom
         │    └─ kriteria lulus (apa yang harus ada di jawaban yang benar)
         ├─ Latihan/praktik
         └─ Perkiraan waktu belajar
```

- **Node kecil**: bisa diselesaikan dalam beberapa jam belajar. Node yang terlalu besar dipecah.
- Setiap fase sebaiknya diakhiri **node proyek kecil** yang menggabungkan materi-materi sebelumnya.
- Prasyarat tidak boleh berputar (A butuh B, B butuh A).
- Yang mengunci node hanya **prasyarat**. Fase hanya pengelompokan dan urutan tampilan.
- **Kriteria lulus** ditulis per capaian dan menyebut *apa yang harus ada* di jawaban yang benar, bukan cara mengujinya.
  Kriteria inilah yang dipakai penilai (bagian 6).

Contoh satu node:

> **Node: Subnetting dengan CIDR**
> Prasyarat: Biner & IP address
> Capaian:
> - Menghitung jumlah host dari prefix /24 sampai /30 *(menerapkan)*
>   Kriteria lulus: semua hasil hitung benar, memakai rumus 2^(32−prefix) − 2, dan menjelaskan kenapa dikurangi 2.
> - Membagi satu network untuk 5 divisi dengan kebutuhan host berbeda *(menganalisis)*
>   Kriteria lulus: setiap subnet cukup untuk kebutuhannya, tidak ada subnet yang tumpang tindih, dan network/broadcast tiap subnet benar.
> - Menjelaskan alasan memilih VLSM dibanding pembagian sama rata *(mengevaluasi)*
>   Kriteria lulus: menyebut pemborosan alamat pada pembagian sama rata, disertai contoh angka dari kasusnya sendiri.
>
> Latihan: soal hitung + kasus pembagian jaringan kantor.

### 3.2 Dua mode roadmap

| Mode | Cara kerja |
|---|---|
| **Berurutan** | Node terkunci sampai semua prasyaratnya dikuasai. |
| **Bebas** | Semua node terbuka. Jika membuka node yang prasyaratnya belum dikuasai, AI lebih dulu mengajukan 1–2 pertanyaan cepat tentang prasyarat itu. Jika ternyata sudah paham, lanjut; jika belum, AI menyarankan mundur dulu, tapi keputusan tetap di tangan pelajar. |

Mode bisa diganti kapan saja.

Prasyarat dianggap terpenuhi bila statusnya **Dikuasai** atau **Perlu diulang**. Prasyarat yang perlu diulang
tidak mengunci ulang node yang bergantung padanya; cukup ditandai sebagai peringatan.

---

## 4. Pembuatan roadmap oleh AI

Roadmap dibuat oleh **AI perancang kurikulum** yang mengikuti prinsip di bagian 2. Prosesnya bertahap, tidak sekali jadi:

1. **Wawancara singkat**
   AI bertanya sedikit demi sedikit:
   - tujuan akhir (apa yang ingin **bisa dilakukan**, bukan sekadar topik),
   - level awal dan pengalaman terkait,
   - waktu belajar per minggu,
   - konteks pemakaian (pekerjaan, proyek),
   - sarana praktik yang tersedia.

2. **Kerangka roadmap**
   AI menyusun capaian akhir, fase, daftar node, dan prasyaratnya. Pelajar bisa minta revisi lewat chat.

3. **Perincian node**
   Setiap node dilengkapi capaian (dengan level Bloom), kriteria lulus, latihan, dan perkiraan waktu.

4. **Tinjau dan edit oleh pelajar**
   Pelajar bisa mengubah judul, urutan, prasyarat, capaian, atau menambah/menghapus node. Setelah cocok, roadmap **diaktifkan** dan siap dipakai.

Langkah 4 wajib ada, karena AI bisa melewatkan topik atau salah mengurutkan.

---

## 5. Belajar lewat chat

Setiap chat **terikat ke satu node**. AI tutor sudah tahu konteksnya: judul node, capaian, status tiap capaian, prasyarat, catatan sebelumnya, dan kesalahan pelajar yang masih aktif (bagian 8).

### Alur dalam satu node

| Tahap | Isi |
|---|---|
| **Cek prasyarat** | Hanya di mode bebas, jika prasyarat belum dikuasai. |
| **Cek awal** | 1–2 pertanyaan terbuka untuk mengukur pengetahuan awal. Jika pelajar ternyata sudah kuat, AI menawarkan langsung ke uji akhir. |
| **Materi** | Dijelaskan per capaian, potongan kecil, dengan contoh nyata. Setiap potongan diakhiri satu pertanyaan terbuka (cek pemahaman), dan AI tidak lanjut sebelum dijawab. Jika salah, AI menjelaskan ulang dengan cara lain. |
| **Latihan** | Soal praktik sesuai node. Pelajar bisa menempel jawaban, kode, atau hasil perintah untuk diperiksa. |
| **Uji akhir** | Minimal satu pertanyaan/soal per capaian, sesuai level Bloom-nya, **tanpa petunjuk**. |
| **Kesimpulan** | AI menyebutkan capaian yang belum lulus dan langkah berikutnya. Pelajar menyimpan bagian penting jawaban tutor sebagai catatan (bagian 8). |

Aturan tambahan:
- Alur ini pedoman, bukan kunci. Pelajar boleh bertanya di luar alur, minta mundur, atau minta langsung uji.
- Saat pelajar bingung (di luar uji akhir), AI memberi **petunjuk bertingkat** dulu, bukan langsung jawaban. Jika pelajar tetap meminta jawabannya, AI boleh memberikannya beserta penjelasan.
- Satu node boleh dipelajari dalam beberapa sesi chat. Sesi lama tetap bisa dibaca.

---

## 6. Uji pemahaman dan aturan lulus

- **Satu-satunya jalan lulus adalah uji akhir.** Cek pemahaman selama materi hanya untuk latihan dan mendeteksi kelemahan.
- Uji akhir adalah **mode khusus** yang dibuka aplikasi (tombol "Mulai uji akhir"), bukan sekadar pesan di chat.
- Penilaian dilakukan **terpisah dari tutor**. Penilai hanya melihat capaian, level Bloom, kriteria lulus, soal, dan
  jawaban pelajar, **tanpa riwayat chat**, supaya tidak terbujuk percakapan dan tidak bermurah hati.
- Penilaian **ketat** berdasarkan kriteria lulus: jawaban sebagian dianggap **belum lulus**.
- Jika pelajar menerima petunjuk saat uji akhir, capaian itu **tidak lulus** pada percobaan tersebut (boleh diuji ulang nanti dengan soal lain).
  Permintaan petunjuk selama mode uji **dicatat aplikasi**, dan pelajar diberi peringatan sebelum petunjuk diberikan.
- Uji akhir boleh diulang kapan saja; cukup capaian yang belum lulus yang diuji ulang, dengan **soal yang berbeda** dari percobaan sebelumnya.
- Setiap penilaian disimpan sebagai **bukti** (pertanyaan, jawaban pelajar, penilaian, dan umpan balik), supaya bisa dicek ulang kapan pun.
- AI tidak boleh mengklaim "node ini sudah dikuasai" sendiri. **Aplikasi** yang menentukan status berdasarkan hasil penilaian yang tercatat.

---

## 7. Status

### Status capaian
- **Belum**: belum lulus uji akhir.
- **Lulus**: lulus uji akhir tanpa petunjuk.
- Jika capaian yang sudah lulus diuji lagi dan gagal, statusnya kembali **Belum** (hasil terbaru yang berlaku).

### Status node

| Status | Kapan |
|---|---|
| **Belum mulai** | Belum pernah dipelajari. |
| **Sedang dipelajari** | Sudah mulai belajar, tapi belum semua capaian lulus. |
| **Dikuasai** | **Semua** capaian lulus di uji akhir. |
| **Perlu diulang** | Pernah dikuasai, tapi perlu diulang (fitur tahap akhir, lihat bagian 10). |

- Status berubah **otomatis** mengikuti hasil uji.
- Pelajar boleh mengubah status secara manual, tapi **wajib menulis alasan**, dan perubahan itu tercatat sebagai perubahan manual.

---

## 8. Catatan per node

- Setiap node punya **catatannya sendiri**. Tidak ada satu catatan besar.
- Catatan dibuat oleh pelajar: di sesi belajar, pelajar **memblok bagian jawaban tutor** lalu menekan
  *Jadikan catatan*. AI merapikan dan mengembangkan potongan itu (tanpa melebar ke topik lain) menjadi
  **satu catatan** berjudul, dikaitkan ke capaian yang paling cocok bila ada. Satu blok = satu catatan;
  AI tidak pernah menulis ulang catatan yang sudah ada.
- Teks asli yang diblok ikut disimpan. Pelajar bisa mengedit judul dan isi, atau menghapus catatan.
- Node juga menampilkan **Kesalahan yang pernah dibuat**: miskonsepsi pelajar beserta koreksinya, masing-masing
  berstatus **aktif** atau **teratasi** (lihat bagian 9).
- Catatan juga dipakai sebagai "ingatan" AI di sesi berikutnya dan di node yang menjadikan node ini prasyarat.
- **Menu Catatan bertingkat**: daftar roadmap → node yang punya catatan (per fase) → catatan di halaman node.
  Node tanpa catatan tidak ditampilkan.

---

## 9. Kelemahan

Kelemahan **tidak dicatat terpisah**: tempatnya di bagian "Kesalahan yang pernah dibuat" pada catatan node (bagian 8).

- Kesalahan dicatat dari **uji akhir** dan **review**, yaitu saat jawaban pelajar dinilai, sebagai kesalahan berstatus **aktif**.
- AI memprioritaskan kesalahan aktif saat menyusun pertanyaan berikutnya.
- Jika kesalahan terbukti teratasi (dijawab benar tanpa petunjuk), statusnya menjadi **teratasi** beserta buktinya.

---

## 10. Mengulang materi (tahap akhir)

- Node yang sudah **Dikuasai** bisa berubah menjadi **Perlu diulang**:
  - setelah jangka waktu tertentu (misalnya 14 hari, lalu makin jarang jika review berikutnya lulus), atau
  - saat pelajar salah menjawab pertanyaan tentang node itu di kesempatan lain.
- Ada daftar **"Review hari ini"** berisi pertanyaan terbuka singkat dari node yang perlu diulang.

---

## 11. Tampilan yang dibutuhkan

| Halaman | Isi |
|---|---|
| **Beranda** | Daftar roadmap, progres (berapa node dikuasai), tombol "Lanjutkan belajar" dan "Roadmap baru". |
| **Pembuat roadmap** | Chat wawancara dengan AI, tampilan kerangka, lalu tombol rinci dan aktifkan. |
| **Roadmap** | Fase dan node dengan warna status (abu: belum mulai, biru: sedang dipelajari, hijau: dikuasai, oranye: perlu diulang, gembok: terkunci), jumlah capaian lulus, pilihan mode berurutan/bebas. |
| **Editor roadmap** | Mengubah fase, node, prasyarat, capaian, dan kriteria lulus. |
| **Halaman node** | Chat tutor + panel capaian (dengan bukti penilaian), catatan, dan kesalahan yang masih aktif. Panel ikut berubah langsung saat capaian lulus atau catatan ditambah. Tombol cepat: "Mulai uji akhir", "Beri petunjuk", "Jelaskan dengan cara lain". |
| **Menu catatan** | Bertingkat: roadmap → node yang punya catatan → catatan. |
| **Pemakaian** | Ringkasan pemakaian AI (perkiraan biaya) per hari/bulan. |

Tampilan harus nyaman dipakai di **HP** maupun laptop. Jawaban AI muncul bertahap (streaming), seperti di Claude.

### Pengalaman chat

Acuannya adalah chat di aplikasi **FixLog** (github.com/rasyidamn/fix-log), yang sudah terasa nyaman dipakai:

- Jawaban **mengalir kata per kata**. Tombol **Stop** menghentikan jawaban; teks yang sudah muncul tetap tersimpan.
- **Buat ulang** jawaban terakhir, **Coba lagi** bila AI gagal menjawab (pesan pelajar tetap tersimpan),
  **salin** pesan dan tombol salin di setiap blok kode.
- Indikator **"Sedang berpikir… N dtk"** sebelum teks pertama muncul.
- Layar ikut turun mengikuti jawaban, kecuali pelajar sedang menggulir ke atas; ada tombol ↓ untuk kembali ke bawah.
- **Lampiran gambar** (screenshot terminal, topologi, hasil kerja).
- Tema terang/gelap.
- Error dari AI ditampilkan dalam Bahasa Indonesia yang jelas (API key salah, kuota habis, timeout, dan sebagainya).

---

## 12. Batasan

- Dipakai **satu orang** (pemilik). Tidak perlu fitur multi-pengguna.
- AI dipakai **lewat API**, bukan model yang dijalankan sendiri di server.
- Hanya bisa diakses oleh pemilik (lewat Tailscale), tidak terbuka ke internet publik.
- Bahasa aplikasi dan AI: **Indonesia**; istilah teknis tetap dalam bentuk aslinya.

---

## 13. Urutan pengembangan

1. **Roadmap & status**: menampilkan roadmap contoh, mode berurutan/bebas, aturan kunci node,
   **impor/ekspor roadmap** (format berkas), dan **ubah status manual dengan alasan** (supaya aturan kunci bisa dicoba
   sebelum ada uji akhir).
2. **Chat tutor**: belajar di sebuah node dengan jawaban bertahap; riwayat tersimpan. Pemakaian AI (token) **dicatat
   sejak tahap ini**, walau halaman Pemakaian baru ada di tahap 5.
3. **Hasil belajar**: uji akhir mengubah status capaian dan node; kelemahan tercatat otomatis dari uji.
4. **Pembuat roadmap AI**: dari wawancara sampai roadmap siap ditinjau. Sebelum tahap ini selesai, roadmap bisa dibuat
   di luar aplikasi lalu diimpor.
5. **Editor & pelengkap**: edit roadmap, indeks catatan, riwayat bukti penilaian, halaman pemakaian.
6. **Siap pakai harian**: chat panjang tetap lancar (AI tidak "lupa"), cadangan data rutin, dan dipasang di VPS.
7. **Mengulang materi**: status "Perlu diulang" dan daftar review harian.

Setiap tahap harus bisa dicoba dan dipakai sebelum lanjut ke tahap berikutnya.
