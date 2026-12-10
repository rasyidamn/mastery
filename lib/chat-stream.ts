import type { AIErrorCode } from "@/lib/ai/errors";
import type { MessageDTO } from "@/server/queries/sessions";

/** Permintaan ke POST /api/sesi/stream. */
export type ChatStreamRequest =
  /** Tanpa sessionId: sesi baru dibuat untuk nodeId. */
  | { action: "send"; sessionId?: string; nodeId?: string; content: string; images?: { mediaType: string; data: string }[] }
  | { action: "retry"; sessionId: string }
  | { action: "regenerate"; sessionId: string };

/** Event NDJSON (satu objek JSON per baris) dari POST /api/sesi/stream. */
export type ChatStreamEvent =
  /** Sesi baru dibuat (hanya untuk pesan pertama). */
  | { type: "session"; sessionId: string; title: string }
  /** Pesan user sudah tersimpan. */
  | { type: "user"; message: MessageDTO }
  /** Pesan asisten lama dihapus untuk dibuat ulang. */
  | { type: "removed"; messageId: string }
  | { type: "start"; provider: string; model: string }
  | { type: "delta"; text: string }
  /** Jawaban selesai dan tersimpan. */
  | { type: "done"; message: MessageDTO }
  /** Dihentikan user; teks sejauh ini tersimpan (null bila belum ada teks). */
  | { type: "stopped"; message: MessageDTO | null }
  | { type: "error"; error: string; code?: AIErrorCode };
