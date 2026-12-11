import "server-only";

import { and, asc, count, eq, gt } from "drizzle-orm";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage, type ChatMessage } from "@/lib/ai";
import { transcriptText } from "@/lib/ai/notes-prompts";
import { SESSION_SUMMARY_SYSTEM, sessionSummaryPrompt, sessionSummarySchema } from "@/lib/ai/summary-prompts";
import { messagesToCompact } from "@/lib/chat-compaction";
import { loadHistory } from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { aiTaskFor, recordUsage } from "@/server/usage";

const { chatSessions, messages, messageAttachments } = schema;

/** Perkiraan "berat" satu gambar dalam hitungan karakter (±1.500 token). */
const IMAGE_CHARS = 5_000;

/**
 * Riwayat untuk AI dengan ringkasan bergulir: bila pesan yang belum diringkas terlalu panjang,
 * pesan lama diringkas lebih dulu dan ringkasannya disimpan di sesi. Bila peringkasan gagal,
 * seluruh riwayat dikirim seperti biasa (lebih mahal, tapi tidak ada yang hilang).
 */
export async function loadAIContext(
  sessionId: string,
  ctx: { nodeId: string | null; signal?: AbortSignal },
): Promise<{ history: ChatMessage[]; summary: string | null }> {
  const [session] = await db
    .select({ summary: chatSessions.summary, summaryUntil: chatSessions.summaryUntil })
    .from(chatSessions)
    .where(eq(chatSessions.id, sessionId));
  let summary = session?.summary ?? null;
  let summaryUntil = session?.summaryUntil ?? null;

  const rows = await db
    .select({
      role: messages.role,
      content: messages.content,
      createdAt: messages.createdAt,
      images: count(messageAttachments.id),
    })
    .from(messages)
    .leftJoin(messageAttachments, eq(messageAttachments.messageId, messages.id))
    .where(summaryUntil ? and(eq(messages.sessionId, sessionId), gt(messages.createdAt, summaryUntil)) : eq(messages.sessionId, sessionId))
    .groupBy(messages.id)
    .orderBy(asc(messages.createdAt));

  const n = messagesToCompact(rows.map((m) => ({ role: m.role, chars: m.content.length + m.images * IMAGE_CHARS })));
  if (n > 0) {
    const old = rows.slice(0, n).map((m) => ({
      role: m.role,
      content: m.images ? `${m.content}\n\n[${m.images} gambar dilampirkan]` : m.content,
    }));
    const next = await summarize(summary, transcriptText(old, 400_000), { sessionId, nodeId: ctx.nodeId, signal: ctx.signal });
    if (next) {
      summary = next;
      summaryUntil = rows[n - 1].createdAt;
      await db.update(chatSessions).set({ summary, summaryUntil }).where(eq(chatSessions.id, sessionId));
    }
  }

  return { history: await loadHistory(sessionId, summaryUntil), summary };
}

async function summarize(
  previous: string | null,
  transcript: string,
  ctx: { sessionId: string; nodeId: string | null; signal?: AbortSignal },
): Promise<string | null> {
  let ai: AIProvider | null = null;
  let usage: AIUsage | null = null;
  try {
    ai = getAI(aiTaskFor("ringkasan"));
    const out = await ai.chatJSON(
      [{ role: "user", content: sessionSummaryPrompt(previous, transcript) }],
      SESSION_SUMMARY_SYSTEM,
      sessionSummarySchema,
      { effort: "low", signal: ctx.signal, onUsage: (u) => (usage = u), conversationId: ctx.sessionId },
    );
    if (usage) await recordUsage(usage, { purpose: "ringkasan", provider: ai.name, sessionId: ctx.sessionId, nodeId: ctx.nodeId, outcome: "done" });
    return out.summary.trim() || null;
  } catch (err) {
    const aiErr = err instanceof AIError ? err : new AIError("unknown", "Gagal meringkas percakapan.", String(err));
    logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, "ringkasan");
    if (usage && ai) await recordUsage(usage, { purpose: "ringkasan", provider: ai.name, sessionId: ctx.sessionId, nodeId: ctx.nodeId, outcome: "error" });
    return null;
  }
}
