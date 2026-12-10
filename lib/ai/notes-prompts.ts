import { z } from "zod";

import { BLOOM_LABELS, type BloomLevel } from "../roadmap/constants";

/** Prompt & skema penulis catatan node dari sebuah sesi chat (SPEC §8–9). */

export const notesUpdateSchema = z.object({
  /** Hanya bagian yang berubah. outcome 0 = bagian Umum. */
  sections: z.array(z.object({ outcome: z.number().int(), content: z.string() })),
  /** outcome 0 = tidak terkait capaian tertentu. */
  newMistakes: z.array(z.object({ outcome: z.number().int(), description: z.string(), correction: z.string() })),
  resolvedMistakes: z.array(z.object({ id: z.string(), evidence: z.string() })),
});
export type NotesUpdate = z.infer<typeof notesUpdateSchema>;

export const NOTES_WRITER_SYSTEM = `Kamu menulis CATATAN BELAJAR satu node dari percakapan antara pelajar dan tutor. Catatan dibaca ulang pelajar nanti dan dipakai sebagai ingatan tutor di sesi berikutnya.

Struktur catatan: satu bagian per capaian (outcome = nomor capaian) dan bagian Umum (outcome = 0, opsional).

Aturan bagian catatan:
- Tulis hanya bagian yang perlu dibuat atau diperbarui berdasarkan percakapan ini. Bagian yang tidak dibahas jangan dikirim.
- Bagian berstatus edited="tidak": tulis ULANG bagian itu secara utuh, menggabungkan isi lama yang masih benar dengan hal baru.
- Bagian berstatus edited="ya" (sudah diedit pelajar): JANGAN mengulang isinya. Tulis HANYA poin baru yang belum ada di sana; aplikasi akan menaruhnya di bawah tulisan pelajar. Bila tidak ada yang baru, jangan kirim bagian itu.
- Isi: inti konsep, contoh, perintah/rumus penting. Ringkas (poin-poin Markdown), akurat, dengan kata-kata yang mudah dibaca ulang. Jangan menulis jalannya percakapan ("tadi kita membahas…").
- Hanya fakta yang benar. Bila pelajar sempat keliru, catat versi yang benar.

Kesalahan yang pernah dibuat:
- newMistakes: miskonsepsi KONSEP yang benar-benar diucapkan/ditunjukkan pelajar di percakapan ini (bukan sekadar belum tahu atau salah ketik), dengan koreksi singkat. Jangan menggandakan kesalahan yang sudah ada di daftar.
- resolvedMistakes: kesalahan aktif (dengan id) yang di percakapan ini terbukti teratasi, yaitu pelajar menjawab benar TANPA petunjuk. Isi evidence dengan ringkasan jawaban yang membuktikannya. Bila ragu, jangan masukkan.

Bahasa Indonesia; istilah teknis tetap dalam bentuk aslinya.`;

export function notesWriterPrompt(input: {
  nodeTitle: string;
  outcomes: { number: number; statement: string; bloom: BloomLevel }[];
  sections: { outcome: number; content: string; edited: boolean }[];
  activeMistakes: { id: string; outcome: number | null; description: string }[];
  transcript: string;
}): string {
  const sections = input.sections.length
    ? input.sections
        .map((s) => `<bagian outcome="${s.outcome}" edited="${s.edited ? "ya" : "tidak"}">\n${s.content}\n</bagian>`)
        .join("\n")
    : "(catatan masih kosong)";
  const mistakes = input.activeMistakes.length
    ? input.activeMistakes.map((m) => `- id=${m.id}${m.outcome ? ` [capaian ${m.outcome}]` : ""}: ${m.description}`).join("\n")
    : "- (tidak ada)";
  return [
    `Node: ${input.nodeTitle}`,
    "",
    "Capaian:",
    ...input.outcomes.map((o) => `${o.number}. ${o.statement} (Bloom: ${BLOOM_LABELS[o.bloom]})`),
    "",
    "Catatan saat ini:",
    sections,
    "",
    "Kesalahan aktif:",
    mistakes,
    "",
    "<percakapan>",
    input.transcript,
    "</percakapan>",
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
