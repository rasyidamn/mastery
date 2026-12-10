import type { ImageMediaType } from "../attachments";
import type { ProviderName } from "./config";

export type { ProviderName };

export type ChatImage = {
  mediaType: ImageMediaType;
  data: Uint8Array;
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  /** Gambar yang dilampirkan user (hanya role user). */
  images?: ChatImage[];
};

/** Pemakaian token satu panggilan AI (untuk halaman Pemakaian, SPEC §11). */
export type AIUsage = {
  /** Model yang benar-benar menjawab (bisa berbeda dari AI_MODEL bila fallback berjalan). */
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Biaya yang dilaporkan provider (hanya claude-cli); API dihitung dari tarif di tahap 5. */
  costUsd: number | null;
};

export type StreamOptions = {
  signal?: AbortSignal;
  /** Dipanggil sekali di akhir (juga saat dihentikan/gagal) bila ada data pemakaian. */
  onUsage?: (usage: AIUsage) => void;
};

/** Kontrak yang dipakai kode fitur. Kode fitur tidak boleh tahu provider mana yang aktif. */
export interface AIProvider {
  readonly name: ProviderName;
  /** Nama model (untuk ditampilkan & disimpan di kolom ai_model). */
  readonly model: string;
  /**
   * Potongan teks (delta) secara berurutan. Melempar AIError bila gagal.
   * Bila `signal` dibatalkan, stream berhenti tanpa error (teks sejauh ini sudah diterima pemanggil).
   */
  chatStream(messages: ChatMessage[], system: string, opts?: StreamOptions): AsyncIterable<string>;
}
