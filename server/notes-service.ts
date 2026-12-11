import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import { NOTES_WRITER_SYSTEM, notesUpdateSchema, notesWriterPrompt, transcriptText } from "@/lib/ai/notes-prompts";
import { idSchema } from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { loadNodeMemory } from "@/server/memory";
import { aiTaskFor, recordUsage } from "@/server/usage";

const { noteSections, mistakes, messages, outcomes, chatSessions } = schema;

export type NotesResult =
  | { ok: true; data: { nodeId: string; sections: number; newMistakes: number; resolvedMistakes: number } }
  | { ok: false; error: string };

export const MAX_NOTE_CHARS = 20_000;

/**
 * Perbarui catatan node dari isi satu sesi chat (SPEC §8). Bagian yang sudah diedit pelajar tidak ditimpa:
 * tulisan AI untuk bagian itu disimpan di aiAdditions (tampil di bawah tulisan pelajar).
 */
export async function updateNotesFromSession(sessionId: string): Promise<NotesResult> {
  if (!idSchema.safeParse(sessionId).success) return { ok: false, error: "ID sesi tidak valid." };
  const session = await db.query.chatSessions.findFirst({
    where: eq(chatSessions.id, sessionId),
    with: { node: true },
  });
  if (!session?.node || !session.nodeId) return { ok: false, error: "Sesi tidak ditemukan." };
  const node = session.node;
  const nodeId = session.nodeId;

  const [history, nodeOutcomes] = await Promise.all([
    db
      .select({ role: messages.role, content: messages.content })
      .from(messages)
      .where(eq(messages.sessionId, sessionId))
      .orderBy(asc(messages.createdAt)),
    db.select().from(outcomes).where(eq(outcomes.nodeId, nodeId)).orderBy(asc(outcomes.position)),
  ]);
  if (!history.some((m) => m.role === "assistant")) {
    return { ok: false, error: "Sesi ini belum berisi jawaban tutor." };
  }
  const memory = await loadNodeMemory(nodeId, nodeOutcomes.map((o) => o.id));
  const activeMistakes = memory.mistakes.filter((m) => m.status === "aktif");

  let ai: AIProvider | null = null;
  let usage: AIUsage | null = null;
  let update;
  try {
    ai = getAI(aiTaskFor("catatan"));
    update = await ai.chatJSON(
      [
        {
          role: "user",
          content: notesWriterPrompt({
            nodeTitle: node.title,
            outcomes: nodeOutcomes.map((o, i) => ({ number: i + 1, statement: o.statement, bloom: o.bloom })),
            sections: memory.sections.map((s) => ({
              outcome: s.number,
              content: [s.content, s.aiAdditions].filter(Boolean).join("\n\n"),
              edited: s.editedByUser,
            })),
            activeMistakes: activeMistakes.map((m) => ({ id: m.id, outcome: m.number, description: m.description })),
            transcript: transcriptText(history, 80_000, session.summary),
          }),
        },
      ],
      NOTES_WRITER_SYSTEM,
      notesUpdateSchema,
      { onUsage: (u) => (usage = u), conversationId: sessionId },
    );
    if (usage) await recordUsage(usage, { purpose: "catatan", provider: ai.name, sessionId, nodeId, outcome: "done" });
  } catch (err) {
    const aiErr = err instanceof AIError ? err : new AIError("unknown", "Terjadi kesalahan tak terduga saat menghubungi AI.", String(err));
    logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, "catatan");
    if (usage && ai) await recordUsage(usage, { purpose: "catatan", provider: ai.name, sessionId, nodeId, outcome: "error" });
    return { ok: false, error: aiErr.message };
  }

  // Aplikasi yang memutuskan: nomor capaian harus valid, kesalahan yang diselesaikan harus aktif.
  const outcomeIdOf = (n: number): string | null | undefined => (n === 0 ? null : nodeOutcomes[n - 1]?.id);
  const existing = new Map(memory.sections.map((s) => [s.outcomeId ?? "umum", s]));
  const activeIds = new Set(activeMistakes.map((m) => m.id));
  let sectionCount = 0;
  let newCount = 0;
  let resolvedCount = 0;

  await db.transaction(async (tx) => {
    const seen = new Set<string>();
    for (const s of update.sections) {
      const outcomeId = outcomeIdOf(s.outcome);
      const content = s.content.trim().slice(0, MAX_NOTE_CHARS);
      const key = outcomeId ?? "umum";
      if (outcomeId === undefined || !content || seen.has(key)) continue;
      seen.add(key);
      const prev = existing.get(key);
      if (!prev) {
        await tx.insert(noteSections).values({ nodeId, outcomeId, content });
      } else if (prev.editedByUser) {
        // Jangan menimpa tulisan pelajar; tambahan AI selalu di bawahnya.
        const additions = [prev.aiAdditions, content].filter(Boolean).join("\n\n");
        await tx.update(noteSections).set({ aiAdditions: additions, updatedAt: new Date() }).where(eq(noteSections.id, prev.id));
      } else {
        await tx.update(noteSections).set({ content, aiAdditions: null, updatedAt: new Date() }).where(eq(noteSections.id, prev.id));
      }
      sectionCount++;
    }

    const known = new Set(memory.mistakes.map((m) => m.description.trim().toLowerCase()));
    for (const m of update.newMistakes) {
      const outcomeId = outcomeIdOf(m.outcome);
      const description = m.description.trim();
      if (!description || !m.correction.trim() || known.has(description.toLowerCase())) continue;
      known.add(description.toLowerCase());
      await tx.insert(mistakes).values({
        nodeId,
        outcomeId: outcomeId ?? null,
        description,
        correction: m.correction.trim(),
        source: "sesi",
        sessionId,
      });
      newCount++;
    }

    for (const r of update.resolvedMistakes) {
      if (!activeIds.has(r.id) || !r.evidence.trim()) continue;
      const done = await tx
        .update(mistakes)
        .set({ status: "teratasi", resolvedEvidence: `Sesi belajar: ${r.evidence.trim()}`, resolvedAt: new Date() })
        .where(and(eq(mistakes.id, r.id), eq(mistakes.status, "aktif")))
        .returning({ id: mistakes.id });
      resolvedCount += done.length;
    }
  });

  return { ok: true, data: { nodeId, sections: sectionCount, newMistakes: newCount, resolvedMistakes: resolvedCount } };
}

/**
 * Pelajar mengedit satu bagian catatan. Tambahan AI yang belum digabung ikut tersimpan di isi
 * (editor menampilkannya), lalu bagian ditandai "diedit pelajar" sehingga AI tidak menimpanya lagi.
 */
export async function saveNoteSection(nodeId: string, outcomeId: string | null, rawContent: string) {
  if (!idSchema.safeParse(nodeId).success) return { ok: false as const, error: "ID node tidak valid." };
  if (outcomeId) {
    const [o] = await db
      .select({ id: outcomes.id })
      .from(outcomes)
      .where(and(eq(outcomes.id, outcomeId), eq(outcomes.nodeId, nodeId)));
    if (!o) return { ok: false as const, error: "Capaian tidak ditemukan di node ini." };
  }
  const content = rawContent.trim();
  if (content.length > MAX_NOTE_CHARS) return { ok: false as const, error: "Catatan terlalu panjang (maks. 20.000 karakter)." };

  const where = and(eq(noteSections.nodeId, nodeId), outcomeId ? eq(noteSections.outcomeId, outcomeId) : isNull(noteSections.outcomeId));
  const [prev] = await db.select({ id: noteSections.id }).from(noteSections).where(where);
  if (prev) {
    await db
      .update(noteSections)
      .set({ content, aiAdditions: null, editedByUser: true, updatedAt: new Date() })
      .where(eq(noteSections.id, prev.id));
  } else if (content) {
    await db.insert(noteSections).values({ nodeId, outcomeId, content, editedByUser: true });
  }
  return { ok: true as const };
}
