/**
 * Ringkasan bergulir untuk chat panjang (SPEC §13 tahap 6: "AI tidak lupa").
 * Pesan lama diringkas sekali lalu disimpan di sesi; AI menerima ringkasan + pesan terbaru utuh.
 * Tampilan chat tetap menampilkan semua pesan.
 */

/** Ringkas bila pesan yang belum diringkas melebihi ini (±25 ribu token). */
export const COMPACT_AT_CHARS = 80_000;
/** Pesan terbaru yang tetap dikirim utuh setelah diringkas. */
export const KEEP_CHARS = 30_000;
/** Minimal pesan terbaru yang tidak pernah diringkas. */
export const KEEP_MIN_MESSAGES = 4;

export type CompactionMessage = { role: "user" | "assistant"; chars: number };

/**
 * Tentukan berapa pesan terlama (dari pesan yang belum diringkas) yang perlu diringkas.
 * 0 = tidak perlu. Sisa pesan selalu diawali pesan pelajar (syarat API) dan memuat
 * setidaknya KEEP_MIN_MESSAGES pesan.
 */
export function messagesToCompact(
  unsummarized: CompactionMessage[],
  opts: { compactAt?: number; keep?: number; keepMin?: number } = {},
): number {
  const compactAt = opts.compactAt ?? COMPACT_AT_CHARS;
  const keep = opts.keep ?? KEEP_CHARS;
  const keepMin = opts.keepMin ?? KEEP_MIN_MESSAGES;
  const total = unsummarized.reduce((n, m) => n + m.chars, 0);
  if (total <= compactAt || unsummarized.length <= keepMin) return 0;

  // Mundur dari pesan terbaru sampai jatah KEEP habis (minimal keepMin pesan).
  let start = unsummarized.length;
  let kept = 0;
  while (start > 0) {
    const next = unsummarized[start - 1];
    const count = unsummarized.length - start;
    if (count >= keepMin && kept + next.chars > keep) break;
    kept += next.chars;
    start--;
  }
  // Sisa harus diawali pesan pelajar: geser maju melewati jawaban AI di batas.
  while (start < unsummarized.length && unsummarized[start].role !== "user") start++;
  // Jangan sampai semua pesan habis diringkas.
  if (start >= unsummarized.length) return 0;
  return start;
}
