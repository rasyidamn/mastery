import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import { MAX_EXCERPT_CHARS, NOTE_FROM_EXCERPT_SYSTEM, noteFromExcerptPrompt, noteFromExcerptSchema } from "@/lib/ai/notes-prompts";
import { validOutcomeNumber } from "@/lib/notes-format";
import { idSchema } from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { aiTaskFor, recordUsage } from "@/server/usage";

const { notes, messages, outcomes, chatSessions } = schema;

export const MAX_NOTE_CHARS = 20_000;
export const MAX_NOTE_TITLE_CHARS = 200;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false, error }) as const;

/**
 * Satu catatan dari teks jawaban tutor yang diblok pelajar (SPEC §8): AI merapikan dan mengembangkan
 * potongan itu; aplikasi yang memeriksa nomor capaian dan menyimpannya.
 */
export async function createNoteFromExcerpt(
  sessionId: string,
  messageId: string,
  rawExcerpt: string,
): Promise<Result<{ id: string; nodeId: string; title: string }>> {
  if (!idSchema.safeParse(sessionId).success || !idSchema.safeParse(messageId).success) return fail("ID tidak valid.");
  const excerpt = rawExcerpt.trim();
  if (!excerpt) return fail("Blok dulu teks yang ingin dijadikan catatan.");
  if (excerpt.length > MAX_EXCERPT_CHARS) return fail("Teks yang diblok terlalu panjang. Pilih bagian yang lebih pendek.");

  const [row] = await db
    .select({ content: messages.content, role: messages.role, nodeId: chatSessions.nodeId })
    .from(messages)
    .innerJoin(chatSessions, eq(chatSessions.id, messages.sessionId))
    .where(and(eq(messages.id, messageId), eq(messages.sessionId, sessionId)));
  if (!row?.nodeId) return fail("Pesan tidak ditemukan di sesi ini.");
  if (row.role !== "assistant") return fail("Hanya jawaban tutor yang bisa dijadikan catatan.");
  const nodeId = row.nodeId;

  const [node, nodeOutcomes] = await Promise.all([
    db.query.nodes.findFirst({ where: eq(schema.nodes.id, nodeId), columns: { title: true } }),
    db.select().from(outcomes).where(eq(outcomes.nodeId, nodeId)).orderBy(asc(outcomes.position)),
  ]);
  if (!node) return fail("Node tidak ditemukan.");

  let ai: AIProvider | null = null;
  let usage: AIUsage | null = null;
  let draft;
  try {
    ai = getAI(aiTaskFor("catatan"));
    draft = await ai.chatJSON(
      [
        {
          role: "user",
          content: noteFromExcerptPrompt({
            nodeTitle: node.title,
            outcomes: nodeOutcomes.map((o, i) => ({ number: i + 1, statement: o.statement, bloom: o.bloom })),
            excerpt,
            message: row.content,
          }),
        },
      ],
      NOTE_FROM_EXCERPT_SYSTEM,
      noteFromExcerptSchema,
      { onUsage: (u) => (usage = u), conversationId: sessionId },
    );
    if (usage) await recordUsage(usage, { purpose: "catatan", provider: ai.name, sessionId, nodeId, outcome: "done" });
  } catch (err) {
    const aiErr = err instanceof AIError ? err : new AIError("unknown", "Terjadi kesalahan tak terduga saat menghubungi AI.", String(err));
    logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, "catatan");
    if (usage && ai) await recordUsage(usage, { purpose: "catatan", provider: ai.name, sessionId, nodeId, outcome: "error" });
    return fail(aiErr.message);
  }

  const content = draft.content.trim().slice(0, MAX_NOTE_CHARS) || excerpt;
  const title = draft.title.trim().slice(0, MAX_NOTE_TITLE_CHARS) || "Catatan";
  const number = validOutcomeNumber(draft.outcome, nodeOutcomes.length);
  const [saved] = await db
    .insert(notes)
    .values({
      nodeId,
      outcomeId: number ? nodeOutcomes[number - 1].id : null,
      sessionId,
      messageId,
      excerpt,
      title,
      content,
    })
    .returning({ id: notes.id });
  return { ok: true, data: { id: saved.id, nodeId, title } };
}

/** Pelajar mengedit judul dan isi catatan. */
export async function updateNote(id: string, rawTitle: string, rawContent: string): Promise<Result<undefined>> {
  if (!idSchema.safeParse(id).success) return fail("ID catatan tidak valid.");
  const title = rawTitle.trim();
  const content = rawContent.trim();
  if (!title) return fail("Judul catatan tidak boleh kosong.");
  if (title.length > MAX_NOTE_TITLE_CHARS) return fail("Judul terlalu panjang (maks. 200 karakter).");
  if (!content) return fail("Isi catatan tidak boleh kosong. Hapus catatannya bila tidak diperlukan.");
  if (content.length > MAX_NOTE_CHARS) return fail("Catatan terlalu panjang (maks. 20.000 karakter).");
  const done = await db.update(notes).set({ title, content }).where(eq(notes.id, id)).returning({ id: notes.id });
  return done.length ? { ok: true, data: undefined } : fail("Catatan tidak ditemukan.");
}

export async function deleteNote(id: string): Promise<Result<undefined>> {
  if (!idSchema.safeParse(id).success) return fail("ID catatan tidak valid.");
  const done = await db.delete(notes).where(eq(notes.id, id)).returning({ id: notes.id });
  return done.length ? { ok: true, data: undefined } : fail("Catatan tidak ditemukan.");
}
