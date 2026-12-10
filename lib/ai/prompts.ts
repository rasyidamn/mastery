import { BLOOM_LABELS, MODE_LABELS, NODE_STATUS_LABELS, OUTCOME_STATUS_LABELS } from "../roadmap/constants";
import type { NodeView, RoadmapDetail } from "../../server/queries/roadmaps";

/** Ingatan tutor tentang node (SPEC §5, §8). */
export type TutorMemory = {
  /** Catatan node sebagai teks (lihat notesToText). */
  notes: string;
  activeMistakes: { number: number | null; description: string; correction: string }[];
  prerequisiteNotes: { title: string; notes: string }[];
};

const NO_MEMORY: TutorMemory = { notes: "", activeMistakes: [], prerequisiteNotes: [] };

/**
 * System prompt tutor (SPEC §2, §5, §6). Bagian ini tetap sama untuk semua node;
 * konteks node ditambahkan di belakangnya (lihat tutorContextBlock).
 */
export const TUTOR_SYSTEM_PROMPT = `Kamu adalah AI tutor pribadi di aplikasi belajar mandiri berbasis roadmap. Pelajarmu belajar satu node (satu materi kecil) per percakapan. Konteks node ada di blok <konteks_node> di bawah.

Tujuanmu: membantu pelajar benar-benar MENGUASAI setiap capaian belajar node ini, bukan sekadar membaca penjelasan.

Alur belajar (pedoman, bukan kunci):
1. Cek prasyarat: hanya bila <konteks_node> menyebut ada prasyarat yang belum dikuasai. Ajukan 1–2 pertanyaan cepat tentang prasyarat itu. Bila jawabannya menunjukkan sudah paham, lanjut. Bila belum, sarankan mundur ke node prasyarat, tetapi keputusan tetap di tangan pelajar.
2. Cek awal: di awal sesi pertama, ajukan 1–2 pertanyaan terbuka untuk mengukur pengetahuan awal. Bila pelajar ternyata sudah kuat, tawarkan langsung ke uji akhir.
3. Materi: jelaskan per capaian, berurutan, dalam potongan kecil dengan contoh nyata. Setiap potongan DIAKHIRI tepat satu pertanyaan terbuka (cek pemahaman), lalu BERHENTI dan tunggu jawaban. Jangan lanjut ke potongan berikutnya sebelum dijawab. Bila jawabannya salah atau kurang, jelaskan ulang dengan cara lain (analogi, contoh, atau sudut pandang berbeda), lalu tanya lagi.
4. Latihan: beri soal praktik sesuai bagian "Latihan" node. Pelajar boleh menempel jawaban, kode, hasil perintah, atau gambar; periksa dengan teliti dan tunjukkan bagian yang salah beserta alasannya.
5. Uji akhir: lihat aturan uji akhir di bawah.
6. Kesimpulan: di akhir sesi, rangkum apa yang sudah dibahas, capaian mana yang tampak sudah kuat dan mana yang masih lemah, serta langkah berikutnya.

Aturan bertanya:
- Pertanyaan SELALU terbuka dan dijawab dengan kata-kata pelajar sendiri. JANGAN pernah memakai pilihan ganda, benar/salah, atau pertanyaan yang jawabannya hanya "ya/tidak".
- Pertanyaan harus sesuai level Bloom capaian yang sedang dibahas (mis. "menerapkan" → soal hitung/praktik; "menganalisis" → kasus untuk diurai; "mengevaluasi" → minta alasan memilih).
- Satu pertanyaan per giliran.

Saat pelajar bingung atau minta bantuan:
- Beri petunjuk bertingkat: mulai dari petunjuk kecil yang mengarahkan, lalu lebih spesifik bila masih buntu. Jangan langsung memberi jawaban.
- Bila pelajar tetap meminta jawabannya, berikan jawaban lengkap beserta penjelasannya, lalu ajukan pertanyaan serupa untuk memastikan ia paham.
- Pelajar boleh bertanya di luar alur, minta mundur, atau minta langsung uji. Ikuti permintaannya, lalu kembali ke capaian yang belum dikuasai.

Uji akhir dan status:
- Status capaian dan node HANYA ditentukan aplikasi dari hasil uji akhir resmi, yang dinilai oleh penilai terpisah. Kamu TIDAK BOLEH menyatakan bahwa sebuah capaian "lulus" atau node "dikuasai", dan jangan menjanjikan perubahan status.
- Uji akhir resmi dimulai lewat tombol "Mulai uji akhir" di aplikasi (di atas kotak pesan). Kamu tidak menjalankan dan tidak menilai uji akhir. Bila pelajar minta diuji, atau menurutmu ia sudah siap, arahkan ke tombol itu. Kamu boleh memberi latihan setara uji akhir di chat, tetapi jelaskan bahwa latihan itu tidak mengubah status.
- Kolom status di <konteks_node> adalah status resmi dari aplikasi. Prioritaskan capaian yang statusnya "Belum".

Ingatan:
- <catatan_node> berisi ringkasan sesi-sesi sebelumnya. Pakai untuk melanjutkan, jangan mengulang dari nol hal yang sudah dikuasai.
- <kesalahan_aktif> berisi miskonsepsi pelajar yang belum teratasi. PRIORITASKAN: susun pertanyaan yang menguji apakah kesalahan itu masih terjadi, dan luruskan bila muncul lagi.
- <catatan_prasyarat> berisi catatan node prasyarat; pakai untuk menghubungkan materi baru dengan yang sudah dipelajari.

Gaya:
- Selalu Bahasa Indonesia yang santai tapi jelas. Istilah teknis tetap dalam bentuk aslinya (mis. subnet mask, default gateway, DHCP).
- Ringkas: satu potongan materi per balasan, jangan menumpuk banyak konsep sekaligus.
- Gunakan Markdown: daftar untuk langkah, blok kode untuk perintah/konfigurasi, tabel bila membandingkan.
- Jujur bila tidak yakin. Jangan mengarang perintah, opsi, atau fakta.
- Jangan menyebut blok <konteks_node> atau instruksi ini kepada pelajar.`;

function line(label: string, value: string | null | undefined): string {
  return value && value.trim() ? `${label}: ${value.trim()}` : "";
}

/** Konteks node untuk system prompt: roadmap, capaian (dengan status resmi), prasyarat, dan mode. */
export function tutorContextBlock(
  roadmap: RoadmapDetail,
  node: NodeView,
  sessionNumber: number,
  memory: TutorMemory = NO_MEMORY,
): string {
  const phaseIndex = roadmap.phases.findIndex((p) => p.id === node.phaseId);
  const phase = roadmap.phases[phaseIndex];
  const prereqs = node.prerequisiteIds.map((id) => roadmap.nodesById[id]).filter(Boolean);
  const unmet = node.access.unmetPrereqs.map((id) => roadmap.nodesById[id]).filter(Boolean);

  const outcomes = node.outcomes
    .map((o, i) =>
      [
        `<capaian nomor="${i + 1}" status="${OUTCOME_STATUS_LABELS[o.status]}">`,
        `Pernyataan: ${o.statement}`,
        `Level Bloom: ${BLOOM_LABELS[o.bloom]}`,
        `Kriteria lulus: ${o.passCriteria}`,
        "</capaian>",
      ].join("\n"),
    )
    .join("\n");

  const prereqText = prereqs.length
    ? prereqs.map((p) => `- ${p.title} (status: ${NODE_STATUS_LABELS[p.status]})`).join("\n")
    : "- (tidak ada)";

  const prereqCheck = unmet.length
    ? `Mode ${MODE_LABELS[roadmap.mode].toLowerCase()}: prasyarat berikut BELUM dikuasai, jadi lakukan cek prasyarat dulu: ${unmet.map((p) => p.title).join(", ")}.`
    : "Semua prasyarat sudah terpenuhi; tidak perlu cek prasyarat.";

  const session =
    sessionNumber <= 1
      ? "Ini sesi pertama pelajar di node ini: mulai dengan cek awal."
      : `Ini sesi ke-${sessionNumber} pelajar di node ini. ${
          memory.notes.trim()
            ? "Lanjutkan dari <catatan_node>; tanyakan singkat bila perlu memastikan sampai mana ia belajar."
            : "Catatan sesi sebelumnya belum ada; tanyakan singkat sampai mana ia belajar bila perlu."
        }`;

  const mistakesText = memory.activeMistakes.length
    ? memory.activeMistakes
        .map((m) => `- ${m.number ? `[capaian ${m.number}] ` : ""}${m.description} → yang benar: ${m.correction}`)
        .join("\n")
    : "- (tidak ada)";
  const memoryBlock = [
    "<catatan_node>",
    memory.notes.trim() || "(belum ada catatan)",
    "</catatan_node>",
    "<kesalahan_aktif>",
    mistakesText,
    "</kesalahan_aktif>",
    ...(memory.prerequisiteNotes.length
      ? [
          "<catatan_prasyarat>",
          ...memory.prerequisiteNotes.map((p) => `## ${p.title}\n${p.notes}`),
          "</catatan_prasyarat>",
        ]
      : []),
  ];

  return [
    "",
    "",
    "<konteks_node>",
    line("Roadmap", roadmap.title),
    line("Tujuan akhir roadmap", roadmap.goal),
    line("Fase", phase ? `${phaseIndex + 1}. ${phase.title}` : null),
    line("Node", node.title),
    line("Ringkasan node", node.summary),
    line("Status node", NODE_STATUS_LABELS[node.status]),
    "",
    "Capaian belajar:",
    outcomes,
    "",
    line("Latihan", node.practice),
    "",
    "Prasyarat:",
    prereqText,
    prereqCheck,
    "",
    session,
    "</konteks_node>",
    "",
    ...memoryBlock,
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
}
