import "server-only";

import type { AIUsage } from "@/lib/ai";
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
