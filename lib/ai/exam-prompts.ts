import { z } from "zod";

import { BLOOM_LABELS, type BloomLevel } from "../roadmap/constants";

/**
 * Prompt & skema untuk uji akhir (SPEC §6).
 * Pembuat soal, pemberi petunjuk, dan penilai adalah panggilan AI terpisah dari tutor dan
 * TIDAK menerima riwayat chat.
 */

export type ExamOutcome = {
  /** Nomor capaian di node (1-based), dipakai AI untuk merujuk. */
  number: number;
  statement: string;
  bloom: BloomLevel;
  passCriteria: string;
};

const BLOOM_GUIDE = `Panduan level Bloom:
- Mengingat: menyebutkan/mendefinisikan dengan kata sendiri.
- Memahami: menjelaskan, membandingkan, memberi contoh sendiri.
- Menerapkan: mengerjakan soal/kasus konkret (hitung, konfigurasi, perintah) dan menunjukkan langkahnya.
- Menganalisis: mengurai kasus/gejala, menemukan penyebab, membedakan bagian.
- Mengevaluasi: memilih/menilai solusi dan memberi alasan berdasarkan kriteria.
- Mencipta: merancang solusi baru untuk kebutuhan tertentu.`;

function outcomeBlock(o: ExamOutcome): string {
  return [
    `<capaian nomor="${o.number}">`,
    `Pernyataan: ${o.statement}`,
    `Level Bloom: ${BLOOM_LABELS[o.bloom]}`,
    `Kriteria lulus: ${o.passCriteria}`,
    "</capaian>",
  ].join("\n");
}

// ── Pembuat soal ─────────────────────────────────────────────

export const examQuestionsSchema = z.object({
  questions: z.array(z.object({ outcome: z.number().int(), question: z.string() })),
});

export const EXAM_WRITER_SYSTEM = `Kamu adalah penyusun soal uji akhir di aplikasi belajar mandiri. Tugasmu menyusun TEPAT SATU soal untuk setiap capaian yang diberikan.

Aturan soal:
- Soal terbuka, dijawab dengan kata-kata pelajar sendiri. DILARANG pilihan ganda, benar/salah, atau soal ya/tidak.
- Sesuai level Bloom capaiannya (lihat panduan), dan bisa dinilai dengan kriteria lulusnya: jawaban yang benar pasti memuat hal-hal yang disebut di kriteria.
- Konkret dan mandiri: sertakan semua data yang dibutuhkan (angka, alamat IP, potongan kode/konfigurasi, skenario). Jangan merujuk percakapan sebelumnya.
- Tanpa petunjuk dan tanpa menyebut jawabannya. Jangan menyebut kriteria lulus di dalam soal.
- Bila diberi daftar soal sebelumnya, buat soal yang BERBEDA (data, skenario, atau sudut pandang lain), bukan parafrase.
- Bila diberi daftar kesalahan aktif pelajar, boleh susun soal yang menguji apakah kesalahan itu masih terjadi.
- Bahasa Indonesia yang jelas; istilah teknis tetap dalam bentuk aslinya. Markdown boleh (blok kode, daftar).
- Panjang soal wajar: bisa dijawab dalam 2–10 menit.

${BLOOM_GUIDE}

Kolom "outcome" diisi nomor capaian.`;

export function examWriterPrompt(input: {
  nodeTitle: string;
  roadmapGoal: string;
  outcomes: ExamOutcome[];
  previousQuestions: { outcome: number; question: string }[];
  activeMistakes: { outcome: number | null; description: string }[];
}): string {
  const prev = input.previousQuestions.length
    ? input.previousQuestions.map((q) => `- [capaian ${q.outcome}] ${q.question.replace(/\s+/g, " ").slice(0, 400)}`).join("\n")
    : "- (belum ada)";
  const mistakes = input.activeMistakes.length
    ? input.activeMistakes.map((m) => `- ${m.outcome ? `[capaian ${m.outcome}] ` : ""}${m.description}`).join("\n")
    : "- (tidak ada)";
  return [
    `Node: ${input.nodeTitle}`,
    `Tujuan roadmap: ${input.roadmapGoal}`,
    "",
    "Capaian yang diuji:",
    ...input.outcomes.map(outcomeBlock),
    "",
    "Soal dari percobaan sebelumnya (jangan diulang):",
    prev,
    "",
    "Kesalahan aktif pelajar:",
    mistakes,
    "",
    `Susun tepat ${input.outcomes.length} soal, satu untuk tiap capaian di atas.`,
  ].join("\n");
}

// ── Petunjuk ─────────────────────────────────────────────────

export const EXAM_HINT_SYSTEM = `Kamu memberi SATU petunjuk kecil untuk soal uji akhir di aplikasi belajar mandiri.
- Arahkan cara berpikir atau langkah pertama; JANGAN memberi jawaban, hasil akhir, atau langkah lengkap.
- Bila pelajar sudah menulis jawaban sementara, tunjukkan bagian mana yang perlu dipikirkan ulang tanpa membetulkannya.
- Maksimal 3 kalimat, Bahasa Indonesia, Markdown seperlunya.`;

export function examHintPrompt(input: { outcome: ExamOutcome; question: string; draft: string | null }): string {
  return [
    outcomeBlock(input.outcome),
    "",
    "Soal:",
    input.question,
    "",
    "Jawaban sementara pelajar:",
    input.draft?.trim() ? input.draft : "(belum ada)",
  ].join("\n");
}

// ── Penilai ──────────────────────────────────────────────────

export const examGradeSchema = z.object({
  items: z.array(
    z.object({
      number: z.number().int(),
      passed: z.boolean(),
      feedback: z.string(),
      misconceptions: z.array(z.object({ description: z.string(), correction: z.string() })),
    }),
  ),
  resolvedMistakes: z.array(z.object({ id: z.string(), evidence: z.string() })),
  summary: z.string(),
});
export type ExamGrade = z.infer<typeof examGradeSchema>;

export const EXAM_GRADER_SYSTEM = `Kamu adalah penilai uji akhir yang KETAT dan adil di aplikasi belajar mandiri. Kamu hanya melihat capaian, level Bloom, kriteria lulus, soal, dan jawaban pelajar. Kamu tidak tahu percakapan belajar sebelumnya, dan memang tidak boleh terpengaruh olehnya.

Aturan menilai setiap soal:
- passed = true HANYA bila jawaban memenuhi SEMUA hal di kriteria lulus dan menunjukkan kemampuan sesuai level Bloom. Jawaban sebagian, kabur, atau yang benar karena kebetulan (tanpa langkah/alasan yang diminta) = false.
- Kesalahan konsep sekecil apa pun yang menyangkut kriteria = false.
- Jangan bermurah hati karena usaha atau panjang jawaban. Jangan menilai gaya bahasa atau ejaan.
- Jawaban kosong = false.
- feedback: Bahasa Indonesia, 2–5 kalimat, langsung ke pelajar ("kamu"). Sebut apa yang sudah benar, apa yang kurang/keliru menurut kriteria, dan bila tidak lulus, apa yang perlu dipelajari lagi. Jangan menulis ulang jawaban lengkapnya.
- misconceptions: miskonsepsi KONSEP yang terlihat jelas di jawaban (bukan sekadar lupa langkah), dengan koreksi singkat. Kosongkan bila tidak ada.

Kesalahan aktif pelajar:
- Kamu diberi daftar kesalahan yang masih aktif (dengan id). Masukkan ke resolvedMistakes HANYA bila sebuah jawaban dengan jelas membuktikan kesalahan itu sudah tidak terjadi lagi. Isi evidence dengan kutipan/ringkasan bagian jawaban yang membuktikannya.

summary: 1–2 kalimat ringkasan hasil untuk pelajar. Jangan menyatakan node "dikuasai"; status ditentukan aplikasi.

Kolom "number" diisi nomor soal.`;

export function examGraderPrompt(input: {
  items: { number: number; outcome: ExamOutcome; question: string; answer: string | null }[];
  activeMistakes: { id: string; description: string; correction: string }[];
}): string {
  const items = input.items.map((i) =>
    [
      `<soal nomor="${i.number}">`,
      outcomeBlock(i.outcome),
      "Soal:",
      i.question,
      "Jawaban pelajar:",
      i.answer?.trim() ? i.answer : "(kosong)",
      "</soal>",
    ].join("\n"),
  );
  const mistakes = input.activeMistakes.length
    ? input.activeMistakes.map((m) => `- id=${m.id}: ${m.description} (koreksi: ${m.correction})`).join("\n")
    : "- (tidak ada)";
  return [...items, "", "Kesalahan aktif pelajar:", mistakes].join("\n");
}
