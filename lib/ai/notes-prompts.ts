import { z } from "zod";

import { BLOOM_LABELS, type BloomLevel } from "../roadmap/constants";

/** Prompt & skema catatan dari teks jawaban tutor yang diblok pelajar (SPEC §8). */

export const MAX_EXCERPT_CHARS = 8_000;
const MAX_MESSAGE_CONTEXT_CHARS = 12_000;

export const noteFromExcerptSchema = z.object({
  title: z.string(),
  /** Nomor capaian yang paling terkait; 0 = umum. */
  outcome: z.number().int(),
  content: z.string(),
});
export type NoteFromExcerpt = z.infer<typeof noteFromExcerptSchema>;

export const NOTE_FROM_EXCERPT_SYSTEM = `Kamu menulis satu CATATAN BELAJAR dari potongan jawaban tutor yang dipilih pelajar. Catatan dibaca ulang pelajar nanti dan dipakai sebagai ingatan tutor di sesi berikutnya.

Aturan:
- Pusat catatan adalah POTONGAN yang dipilih. Rapikan dan kembangkan: jelaskan istilah yang belum jelas, lengkapi langkah atau alasan yang terpotong, beri contoh singkat bila membantu.
- Jangan melebar ke topik lain di luar potongan. Pesan lengkap tutor hanya konteks untuk memahami potongan.
- Hanya fakta yang benar. Bila potongan mengandung kekeliruan, tulis versi yang benar.
- Format Markdown yang ringkas: poin-poin, blok kode untuk perintah/kode, tabel bila memang lebih jelas. Jangan menulis jalannya percakapan ("tutor menjelaskan…").
- title: judul pendek (maks. 8 kata) yang menyebut inti catatan.
- outcome: nomor capaian yang paling terkait, atau 0 bila tidak ada yang cocok.

Bahasa Indonesia; istilah teknis tetap dalam bentuk aslinya.`;

export function noteFromExcerptPrompt(input: {
  nodeTitle: string;
  outcomes: { number: number; statement: string; bloom: BloomLevel }[];
  excerpt: string;
  message: string;
}): string {
  const message =
    input.message.length > MAX_MESSAGE_CONTEXT_CHARS ? `${input.message.slice(0, MAX_MESSAGE_CONTEXT_CHARS)}\n[…]` : input.message;
  return [
    `Node: ${input.nodeTitle}`,
    "",
    "Capaian:",
    ...(input.outcomes.length
      ? input.outcomes.map((o) => `${o.number}. ${o.statement} (Bloom: ${BLOOM_LABELS[o.bloom]})`)
      : ["(tidak ada)"]),
    "",
    "<pesan_tutor>",
    message,
    "</pesan_tutor>",
    "",
    "<potongan>",
    input.excerpt,
    "</potongan>",
  ].join("\n");
}

/** Riwayat chat sebagai teks untuk penulis catatan. Bagian awal dipotong bila terlalu panjang. */
export function transcriptText(
  messages: { role: "user" | "assistant"; content: string }[],
  maxChars = 80_000,
  summary?: string | null,
): string {
  const parts = messages.map((m) => `${m.role === "user" ? "PELAJAR" : "TUTOR"}:\n${m.content}`);
  let text = parts.join("\n\n---\n\n");
  if (text.length > maxChars) {
    // Percakapan panjang: bagian awal diwakili ringkasan sesi (bila ada).
    const head = summary ? `[Ringkasan bagian awal percakapan]\n${summary}` : "[…bagian awal percakapan dipotong…]";
    text = `${head}\n\n---\n\n[…]\n\n${text.slice(-maxChars)}`;
  }
  return text;
}
