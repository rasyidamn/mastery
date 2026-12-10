import "server-only";

/**
 * Jawaban AI yang sedang dialirkan, per sesi chat (satu proses server).
 * - Mencegah dua jawaban bersamaan untuk sesi yang sama (mis. dua tab).
 * - Tombol Stop membatalkan jawaban lewat AbortController di sini.
 */
const g = globalThis as unknown as { __masteryActiveStreams?: Map<string, AbortController> };
export const activeStreams = (g.__masteryActiveStreams ??= new Map<string, AbortController>());
