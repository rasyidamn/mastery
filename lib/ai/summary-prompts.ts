import { z } from "zod";

export const sessionSummarySchema = z.object({
  summary: z.string().min(1).describe("Ringkasan percakapan dalam Bahasa Indonesia, poin-poin Markdown."),
});

export const SESSION_SUMMARY_SYSTEM = `Kamu meringkas bagian awal sebuah percakapan belajar yang panjang, supaya AI yang melanjutkan percakapan tidak "lupa".
Ringkasan ini menggantikan pesan-pesan lama: apa pun yang tidak kamu tulis akan hilang dari ingatan AI.

Tulis dalam Bahasa Indonesia (istilah teknis tetap asli), berupa poin-poin Markdown, maksimal ±700 kata. Simpan:
- materi/capaian yang sudah dibahas dan sampai mana penjelasannya;
- jawaban pelajar yang penting: mana yang benar, mana yang salah, dan miskonsepsi yang muncul (tulis spesifik, beserta koreksinya);
- contoh, angka, konfigurasi, atau kasus konkret yang dipakai dan mungkin dirujuk lagi;
- keputusan, janji, atau langkah berikutnya yang sudah disepakati (misalnya "berikutnya latihan soal X");
- preferensi pelajar (gaya penjelasan, tempo, konteks pekerjaan) dan informasi yang ia berikan tentang dirinya;
- untuk wawancara pembuat roadmap: jawaban pelajar tentang tujuan, level awal, waktu, konteks, dan sarana praktik.

Jangan menambahkan hal yang tidak ada di percakapan. Jangan menulis basa-basi.
Jika ada ringkasan sebelumnya, gabungkan: pertahankan isinya yang masih relevan dan perbarui dengan bagian percakapan baru.`;

export function sessionSummaryPrompt(previous: string | null, transcript: string): string {
  return [
    previous ? `<ringkasan_sebelumnya>\n${previous}\n</ringkasan_sebelumnya>` : null,
    `<percakapan_untuk_diringkas>\n${transcript}\n</percakapan_untuk_diringkas>`,
    "Tulis ringkasan gabungan yang baru.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Blok ringkasan yang ditambahkan ke system prompt. */
export function summaryContextBlock(summary: string): string {
  return `<ringkasan_percakapan_sebelumnya>
Pesan-pesan awal sesi ini sudah diringkas di bawah (pesan setelahnya dikirim utuh). Anggap isinya sebagai bagian dari percakapan.
${summary}
</ringkasan_percakapan_sebelumnya>`;
}
