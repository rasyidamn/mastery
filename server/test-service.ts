import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import {
  EXAM_GRADER_SYSTEM,
  EXAM_HINT_SYSTEM,
  EXAM_WRITER_SYSTEM,
  examGradeSchema,
  examGraderPrompt,
  examHintPrompt,
  examQuestionsSchema,
  examWriterPrompt,
  type ExamOutcome,
} from "@/lib/ai/exam-prompts";
import { reviewFieldsForTransition } from "@/lib/roadmap/review-rules";
import { applyResults, decidePass, nodeStatusAfterTest, outcomesToTest } from "@/lib/roadmap/test-rules";
import { getTutorTarget, idSchema } from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { loadNodeMemory } from "@/server/memory";
import { aiTaskFor, recordUsage, type UsagePurpose } from "@/server/usage";

const { testAttempts, testItems, outcomes, nodes, mistakes } = schema;

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false, error }) as const;

export const MAX_ANSWER_CHARS = 20_000;

/** Jalankan panggilan AI dengan pencatatan pemakaian & error berbahasa Indonesia. */
async function callAI<T>(
  purpose: UsagePurpose,
  nodeId: string,
  sessionId: string | null,
  fn: (ai: AIProvider, onUsage: (u: AIUsage) => void) => Promise<T>,
): Promise<ServiceResult<T>> {
  let ai: AIProvider | null = null;
  let usage: AIUsage | null = null;
  try {
    ai = getAI(aiTaskFor(purpose));
    const data = await fn(ai, (u) => (usage = u));
    if (usage) await recordUsage(usage, { purpose, provider: ai.name, nodeId, sessionId, outcome: "done" });
    return { ok: true, data };
  } catch (err) {
    const aiErr = err instanceof AIError ? err : new AIError("unknown", "Terjadi kesalahan tak terduga saat menghubungi AI.", String(err));
    logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, purpose);
    if (usage && ai) await recordUsage(usage, { purpose, provider: ai.name, nodeId, sessionId, outcome: "error" });
    return fail(aiErr.message);
  }
}

function toExamOutcome(o: { statement: string; bloom: ExamOutcome["bloom"]; passCriteria: string }, number: number): ExamOutcome {
  return { number, statement: o.statement, bloom: o.bloom, passCriteria: o.passCriteria };
}

/** Uji yang sedang berlangsung untuk node ini (paling banyak satu). */
export async function findOpenAttempt(nodeId: string) {
  const [row] = await db
    .select({ id: testAttempts.id })
    .from(testAttempts)
    .where(and(eq(testAttempts.nodeId, nodeId), eq(testAttempts.state, "berlangsung")))
    .limit(1);
  return row ?? null;
}

/**
 * Mulai uji akhir: AI menyusun satu soal per capaian yang belum lulus (semua bila sudah lulus semua),
 * berbeda dari soal percobaan sebelumnya. Bila ada uji yang masih berlangsung, itu yang dipakai.
 */
export async function startTest(nodeId: string, sessionId: string | null): Promise<ServiceResult<{ attemptId: string }>> {
  if (!idSchema.safeParse(nodeId).success) return fail("ID node tidak valid.");
  if (sessionId && !idSchema.safeParse(sessionId).success) sessionId = null;
  const open = await findOpenAttempt(nodeId);
  if (open) return { ok: true, data: { attemptId: open.id } };

  const target = await getTutorTarget(nodeId);
  if ("error" in target) return fail(target.error);
  const { roadmap, node } = target;
  if (!node.outcomes.length) return fail("Node ini belum punya capaian untuk diuji.");

  const numbered = node.outcomes.map((o, i) => ({ ...o, number: i + 1 }));
  const tested = outcomesToTest(numbered);
  const testedIds = tested.map((o) => o.id);

  const [previous, memory] = await Promise.all([
    db
      .select({ outcomeId: testItems.outcomeId, question: testItems.question })
      .from(testItems)
      .where(inArray(testItems.outcomeId, testedIds)),
    loadNodeMemory(nodeId, node.outcomes.map((o) => o.id)),
  ]);
  const numberOf = new Map(numbered.map((o) => [o.id, o.number]));

  const result = await callAI("uji_soal", nodeId, sessionId, (ai, onUsage) =>
    ai.chatJSON(
      [
        {
          role: "user",
          content: examWriterPrompt({
            nodeTitle: node.title,
            roadmapGoal: roadmap.goal,
            outcomes: tested.map((o) => toExamOutcome(o, o.number)),
            previousQuestions: previous.map((p) => ({ outcome: numberOf.get(p.outcomeId) ?? 0, question: p.question })),
            activeMistakes: memory.mistakes
              .filter((m) => m.status === "aktif")
              .map((m) => ({ outcome: m.number, description: m.description })),
          }),
        },
      ],
      EXAM_WRITER_SYSTEM,
      examQuestionsSchema,
      { onUsage },
    ),
  );
  if (!result.ok) return result;

  // Aplikasi yang memutuskan: tepat satu soal untuk setiap capaian yang diuji.
  const byNumber = new Map<number, string>();
  for (const q of result.data.questions) {
    if (q.question.trim() && !byNumber.has(q.outcome)) byNumber.set(q.outcome, q.question.trim());
  }
  const missing = tested.filter((o) => !byNumber.has(o.number));
  if (missing.length) {
    console.error(`[ai] uji_soal: soal untuk capaian ${missing.map((o) => o.number).join(", ")} tidak ada`);
    return fail("AI tidak menyusun soal untuk semua capaian. Coba lagi.");
  }

  const attemptId = await db.transaction(async (tx) => {
    const [attempt] = await tx.insert(testAttempts).values({ nodeId, sessionId }).returning({ id: testAttempts.id });
    await tx.insert(testItems).values(
      tested.map((o, i) => ({ attemptId: attempt.id, outcomeId: o.id, position: i, question: byNumber.get(o.number)! })),
    );
    return attempt.id;
  });
  return { ok: true, data: { attemptId } };
}

async function openItem(itemId: string) {
  if (!idSchema.safeParse(itemId).success) return null;
  const [row] = await db
    .select({ item: testItems, state: testAttempts.state, nodeId: testAttempts.nodeId, sessionId: testAttempts.sessionId })
    .from(testItems)
    .innerJoin(testAttempts, eq(testAttempts.id, testItems.attemptId))
    .where(eq(testItems.id, itemId));
  return row ?? null;
}

/** Simpan jawaban sementara (autosave). */
export async function saveAnswer(itemId: string, answer: string): Promise<ServiceResult<null>> {
  const row = await openItem(itemId);
  if (!row) return fail("Soal tidak ditemukan.");
  if (row.state !== "berlangsung") return fail("Uji ini sudah selesai.");
  await db.update(testItems).set({ answer: answer.slice(0, MAX_ANSWER_CHARS) }).where(eq(testItems.id, itemId));
  return { ok: true, data: null };
}

/**
 * Petunjuk saat uji (SPEC §6): permintaan dicatat dulu, lalu AI memberi petunjuk kecil.
 * Capaian yang menerima petunjuk tidak lulus pada percobaan ini.
 */
export async function requestHint(itemId: string, draft: string): Promise<ServiceResult<{ hint: string }>> {
  const row = await openItem(itemId);
  if (!row) return fail("Soal tidak ditemukan.");
  if (row.state !== "berlangsung") return fail("Uji ini sudah selesai.");
  if (row.item.hint) return { ok: true, data: { hint: row.item.hint } };

  await db
    .update(testItems)
    .set({ hintRequestedAt: row.item.hintRequestedAt ?? new Date(), answer: draft.slice(0, MAX_ANSWER_CHARS) })
    .where(eq(testItems.id, itemId));

  const [outcome] = await db.select().from(outcomes).where(eq(outcomes.id, row.item.outcomeId));
  const result = await callAI("uji_petunjuk", row.nodeId, row.sessionId, async (ai, onUsage) => {
    let text = "";
    for await (const d of ai.chatStream(
      [{ role: "user", content: examHintPrompt({ outcome: toExamOutcome(outcome, 1), question: row.item.question, draft }) }],
      EXAM_HINT_SYSTEM,
      { onUsage },
    )) {
      text += d;
    }
    if (!text.trim()) throw new AIError("invalid_output", "AI tidak memberi petunjuk. Coba lagi.", "Petunjuk kosong");
    return text.trim();
  });
  if (!result.ok) return result;
  await db.update(testItems).set({ hint: result.data }).where(eq(testItems.id, itemId));
  return { ok: true, data: { hint: result.data } };
}

export async function cancelTest(attemptId: string): Promise<ServiceResult<{ nodeId: string }>> {
  if (!idSchema.safeParse(attemptId).success) return fail("ID uji tidak valid.");
  const [row] = await db
    .update(testAttempts)
    .set({ state: "dibatalkan", finishedAt: new Date() })
    .where(and(eq(testAttempts.id, attemptId), eq(testAttempts.state, "berlangsung")))
    .returning({ nodeId: testAttempts.nodeId });
  if (!row) return fail("Uji ini sudah tidak berlangsung.");
  return { ok: true, data: { nodeId: row.nodeId } };
}

/**
 * Kirim jawaban untuk dinilai. Penilai AI terpisah dari tutor dan tanpa riwayat chat;
 * aplikasi yang memutuskan lulus (decidePass) lalu memperbarui status capaian, status node,
 * kesalahan, dan menyimpan semuanya sebagai bukti. Bila penilaian gagal, jawaban tetap tersimpan
 * dan uji tetap berlangsung (bisa dikirim ulang).
 */
export async function submitTest(
  attemptId: string,
  answers: Record<string, string>,
): Promise<ServiceResult<{ nodeId: string }>> {
  if (!idSchema.safeParse(attemptId).success) return fail("ID uji tidak valid.");
  const attempt = await db.query.testAttempts.findFirst({
    where: eq(testAttempts.id, attemptId),
    with: { items: { orderBy: [asc(testItems.position)], with: { outcome: true } } },
  });
  if (!attempt) return fail("Uji tidak ditemukan.");
  if (attempt.state !== "berlangsung") return fail("Uji ini sudah selesai.");

  // Simpan jawaban terakhir dulu, supaya tidak hilang bila penilaian gagal.
  const items = attempt.items.map((i) => ({
    ...i,
    answer: (answers[i.id] ?? i.answer ?? "").slice(0, MAX_ANSWER_CHARS),
  }));
  await db.transaction(async (tx) => {
    for (const i of items) await tx.update(testItems).set({ answer: i.answer }).where(eq(testItems.id, i.id));
  });

  const nodeOutcomes = await db
    .select({ id: outcomes.id, status: outcomes.status })
    .from(outcomes)
    .where(eq(outcomes.nodeId, attempt.nodeId))
    .orderBy(asc(outcomes.position));
  const memory = await loadNodeMemory(attempt.nodeId, nodeOutcomes.map((o) => o.id));
  const activeMistakes = memory.mistakes.filter((m) => m.status === "aktif");

  const graded = await callAI("uji_nilai", attempt.nodeId, attempt.sessionId, (ai, onUsage) =>
    ai.chatJSON(
      [
        {
          role: "user",
          content: examGraderPrompt({
            items: items.map((i, idx) => ({
              number: idx + 1,
              outcome: toExamOutcome(i.outcome, nodeOutcomes.findIndex((o) => o.id === i.outcomeId) + 1),
              question: i.question,
              answer: i.answer,
            })),
            activeMistakes: activeMistakes.map((m) => ({ id: m.id, description: m.description, correction: m.correction })),
          }),
        },
      ],
      EXAM_GRADER_SYSTEM,
      examGradeSchema,
      { onUsage, effort: "high" },
    ),
  );
  if (!graded.ok) return graded;

  const gradeByNumber = new Map(graded.data.items.map((g) => [g.number, g]));
  const missing = items.filter((_, idx) => !gradeByNumber.has(idx + 1));
  if (missing.length) return fail("Penilaian AI tidak lengkap. Kirim ulang untuk menilai lagi.");

  const decisions = items.map((i, idx) => {
    const g = gradeByNumber.get(idx + 1)!;
    const passed = decidePass({ answer: i.answer, hint: i.hint, graderPassed: g.passed });
    const note = i.hint ? "Tidak lulus karena memakai petunjuk pada percobaan ini." : !i.answer.trim() ? "Tidak dijawab." : null;
    return { item: i, grade: g, passed, feedback: [note, g.feedback.trim()].filter(Boolean).join(" ") };
  });

  const activeIds = new Set(activeMistakes.map((m) => m.id));
  const resolved = graded.data.resolvedMistakes.filter((r) => activeIds.has(r.id) && r.evidence.trim());

  class AlreadyFinished extends Error {}
  try {
    await db.transaction(async (tx) => {
      const now = new Date();
      // Kunci percobaan: pengiriman ganda (dua tab / klik dua kali) hanya dinilai sekali.
      const [claimed] = await tx
        .update(testAttempts)
        .set({ state: "selesai", finishedAt: now, summary: graded.data.summary.trim() || null })
        .where(and(eq(testAttempts.id, attemptId), eq(testAttempts.state, "berlangsung")))
        .returning({ id: testAttempts.id });
      if (!claimed) throw new AlreadyFinished();
      for (const d of decisions) {
        await tx
          .update(testItems)
          .set({ passed: d.passed, feedback: d.feedback, gradedAt: now })
          .where(eq(testItems.id, d.item.id));
        await tx.update(outcomes).set({ status: d.passed ? "lulus" : "belum" }).where(eq(outcomes.id, d.item.outcomeId));
        const misconceptions = d.grade.misconceptions.filter((m) => m.description.trim() && m.correction.trim());
        if (misconceptions.length) {
          await tx.insert(mistakes).values(
            misconceptions.map((m) => ({
              nodeId: attempt.nodeId,
              outcomeId: d.item.outcomeId,
              description: m.description.trim(),
              correction: m.correction.trim(),
              source: "uji" as const,
              testItemId: d.item.id,
            })),
          );
        }
      }
      for (const r of resolved) {
        await tx
          .update(mistakes)
          .set({ status: "teratasi", resolvedEvidence: `Uji akhir: ${r.evidence.trim()}`, resolvedAt: now })
          .where(and(eq(mistakes.id, r.id), eq(mistakes.status, "aktif")));
      }

      // Status node mengikuti hasil terbaru semua capaian.
      const after = applyResults(
        nodeOutcomes,
        decisions.map((d) => ({ outcomeId: d.item.outcomeId, passed: d.passed })),
      );
      const [node] = await tx
        .select({ status: nodes.status, reviewIntervalDays: nodes.reviewIntervalDays })
        .from(nodes)
        .where(eq(nodes.id, attempt.nodeId))
        .for("update");
      const next = nodeStatusAfterTest(node.status, after);
      const passedCount = after.filter((o) => o.status === "lulus").length;
      await tx
        .update(nodes)
        .set({
          status: next,
          statusSource: "otomatis",
          ...reviewFieldsForTransition(node.status, next, node.reviewIntervalDays, new Date()),
        })
        .where(eq(nodes.id, attempt.nodeId));
      if (next !== node.status) {
        await tx.insert(schema.nodeStatusChanges).values({
          nodeId: attempt.nodeId,
          fromStatus: node.status,
          toStatus: next,
          source: "otomatis",
          reason: `Uji akhir: ${passedCount}/${after.length} capaian lulus`,
        });
      }
    });
  } catch (err) {
    if (err instanceof AlreadyFinished) return fail("Uji ini sudah dinilai.");
    throw err;
  }

  return { ok: true, data: { nodeId: attempt.nodeId } };
}
