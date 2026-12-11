import "server-only";

import type { AIUsage } from "@/lib/ai";
import type { AITask } from "@/lib/ai/config";
import { db, schema } from "@/server/db";

export type UsagePurpose =
  | "tutor"
  | "ringkasan"
  | "review_soal"
  | "review_nilai"
  | "uji_soal"
  | "uji_petunjuk"
  | "uji_nilai"
  | "catatan"
  | "perancang"
  | "perancang_kerangka"
  | "perancang_rincian";

/** Pekerjaan AI (penentu model, lihat AI_MODEL_<PEKERJAAN>) untuk tiap kegunaan. */
const PURPOSE_TASK: Record<UsagePurpose, AITask> = {
  tutor: "tutor",
  ringkasan: "catatan",
  catatan: "catatan",
  review_soal: "review",
  review_nilai: "review",
  uji_soal: "uji",
  uji_petunjuk: "uji",
  uji_nilai: "uji",
  perancang: "perancang",
  perancang_kerangka: "perancang",
  perancang_rincian: "perancang",
};

export const aiTaskFor = (purpose: UsagePurpose): AITask => PURPOSE_TASK[purpose];

/** Catat pemakaian token satu panggilan AI. Gagal mencatat tidak boleh menggagalkan fitur. */
export async function recordUsage(
  usage: AIUsage,
  ctx: {
    purpose: UsagePurpose;
    provider: string;
    sessionId?: string | null;
    nodeId?: string | null;
    outcome: "done" | "stopped" | "error";
  },
) {
  try {
    await db.insert(schema.aiUsage).values({
      purpose: ctx.purpose,
      provider: ctx.provider,
      model: usage.model,
      sessionId: ctx.sessionId ?? null,
      nodeId: ctx.nodeId ?? null,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
      costUsd: usage.costUsd,
      outcome: ctx.outcome,
    });
  } catch (err) {
    console.error("[Mastery] Gagal mencatat pemakaian AI:", err);
  }
}
