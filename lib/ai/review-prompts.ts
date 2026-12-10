import { z } from "zod";

import { BLOOM_LABELS, type BloomLevel } from "../roadmap/constants";

/** Mengulang materi (SPEC §10): satu pertanyaan terbuka singkat per node yang perlu diulang. */

export type ReviewTarget = {
  /** Nomor urut di permintaan ini (1-based). */
  number: number;
  nodeTitle: string;
  statement: string;
  bloom: BloomLevel;
  passCriteria: string;
  previousQuestions: string[];
};

export const reviewQuestionsSchema = z.object({
  questions: z.array(z.object({ number: z.number().int(), question: z.string() })),
});

export const REVIEW_WRITER_SYSTEM = `Kamu menyusun pertanyaan REVIEW singkat di aplikasi belajar mandiri. Pelajar sudah pernah menguasai materi ini; review mengecek apakah ia masih ingat dan masih bisa memakainya.

Untuk setiap target, tulis TEPAT SATU pertanyaan:
- Terbuka, dijawab dengan kata-kata sendiri dalam 2–5 menit (beberapa kalimat atau satu perhitungan/konfigurasi kecil). DILARANG pilihan ganda, benar/salah, ya/tidak.
- Menguji inti capaian sesuai level Bloom-nya, sehingga bisa dinilai dengan kriteria lulusnya. Lebih ringkas dari soal uji akhir.
- Mandiri: sertakan data yang dibutuhkan (angka, alamat, potongan konfigurasi, skenario singkat). Jangan merujuk percakapan sebelumnya.
- Tanpa petunjuk, tanpa menyebut jawaban atau kriteria lulus.
- BERBEDA dari pertanyaan sebelumnya yang diberikan (data/skenario/sudut pandang lain).
- Bahasa Indonesia yang jelas; istilah teknis tetap asli. Markdown boleh.

Kolom "number" diisi nomor target.`;

export function reviewWriterPrompt(targets: ReviewTarget[]): string {
  return targets
    .map((t) =>
      [
        `<target nomor="${t.number}">`,
        `Node: ${t.nodeTitle}`,
        `Capaian: ${t.statement}`,
        `Level Bloom: ${BLOOM_LABELS[t.bloom]}`,
        `Kriteria lulus: ${t.passCriteria}`,
        "Pertanyaan sebelumnya (jangan diulang):",
        t.previousQuestions.length ? t.previousQuestions.map((q) => `- ${q.replace(/\s+/g, " ").slice(0, 300)}`).join("\n") : "- (belum ada)",
        "</target>",
      ].join("\n"),
    )
    .join("\n\n");
}

export const reviewGradeSchema = z.object({
  passed: z.boolean(),
  feedback: z.string(),
  misconceptions: z.array(z.object({ description: z.string(), correction: z.string() })),
});
export type ReviewGrade = z.infer<typeof reviewGradeSchema>;

export const REVIEW_GRADER_SYSTEM = `Kamu menilai jawaban pertanyaan REVIEW di aplikasi belajar mandiri. Kamu hanya melihat capaian, level Bloom, kriteria lulus, pertanyaan, dan jawaban pelajar.

- passed = true bila jawaban benar dan menunjukkan pelajar masih menguasai inti capaian, sejauh yang ditanyakan pertanyaan itu (pertanyaan review lebih ringkas dari uji akhir; jangan menuntut hal di kriteria yang memang tidak ditanyakan).
- Kesalahan konsep, jawaban kabur, atau benar karena kebetulan tanpa alasan/langkah yang diminta = false. Jangan bermurah hati karena usaha atau panjang jawaban. Jangan menilai ejaan.
- feedback: Bahasa Indonesia, 2–4 kalimat, langsung ke pelajar ("kamu"): apa yang sudah benar, apa yang keliru/kurang, dan bila tidak lulus, apa yang perlu diulang. Jangan menulis ulang jawaban lengkap.
- misconceptions: miskonsepsi konsep yang jelas terlihat, dengan koreksi singkat. Kosongkan bila tidak ada.`;

export function reviewGraderPrompt(input: {
  statement: string;
  bloom: BloomLevel;
  passCriteria: string;
  question: string;
  answer: string;
}): string {
  return [
    `Capaian: ${input.statement}`,
    `Level Bloom: ${BLOOM_LABELS[input.bloom]}`,
    `Kriteria lulus: ${input.passCriteria}`,
    "",
    "Pertanyaan:",
    input.question,
    "",
    "Jawaban pelajar:",
    input.answer,
  ].join("\n");
}
