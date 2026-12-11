import "server-only";

import { and, desc, eq, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import {
  REVIEW_GRADER_SYSTEM,
  REVIEW_WRITER_SYSTEM,
  reviewGradeSchema,
  reviewGraderPrompt,
  reviewQuestionsSchema,
  reviewWriterPrompt,
  type ReviewTarget,
} from "@/lib/ai/review-prompts";
import { canReview, pickReviewOutcome, scheduleOnMastered } from "@/lib/roadmap/review-rules";
import { db, schema } from "@/server/db";
import { applyDueReviews } from "@/server/review-schedule";
import { aiTaskFor, recordUsage, type UsagePurpose } from "@/server/usage";

const { nodes, outcomes, reviewItems, testItems, mistakes, nodeStatusChanges } = schema;

/** Maksimal node yang disiapkan pertanyaannya sekaligus. */
export const REVIEW_BATCH = 10;
const MAX_ANSWER_CHARS = 20_000;
export const REVIEW_TZ = "Asia/Jakarta";

/** Awal hari ini (zona Asia/Jakarta) sebagai Date. */
export function startOfToday(now = new Date()): Date {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: REVIEW_TZ }).format(now);
  return new Date(`${day}T00:00:00+07:00`);
}

async function withAI<T>(
  purpose: UsagePurpose,
  nodeId: string | null,
  run: (ai: AIProvider, onUsage: (u: AIUsage) => void) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  let ai: AIProvider | null = null;
  let usage: AIUsage | null = null;
  try {
    ai = getAI(aiTaskFor(purpose));
    const value = await run(ai, (u) => (usage = u));
    if (usage) await recordUsage(usage, { purpose, provider: ai.name, nodeId, outcome: "done" });
    return { ok: true, value };
  } catch (err) {
    const aiErr = err instanceof AIError ? err : new AIError("unknown", "Terjadi kesalahan tak terduga saat menghubungi AI.", String(err));
    logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, purpose);
    if (usage && ai) await recordUsage(usage, { purpose, provider: ai.name, nodeId, outcome: "error" });
    return { ok: false, error: aiErr.message };
  }
}

/**
 * Node yang bisa mendapat pertanyaan review sekarang: Perlu diulang, semua capaian lulus,
 * belum punya pertanyaan terbuka, dan belum dijawab hari ini (satu review per node per hari).
 */
export async function reviewCandidates(now = new Date()) {
  const rows = await db.query.nodes.findMany({
    where: eq(nodes.status, "perlu_diulang"),
    columns: { id: true, title: true, status: true },
    with: { outcomes: { columns: { id: true, statement: true, bloom: true, passCriteria: true, status: true, position: true } } },
  });
  const reviewable = rows.filter((n) => canReview(n.status, n.outcomes));
  if (!reviewable.length) return [];
  const ids = reviewable.map((n) => n.id);
  const busy = await db
    .selectDistinct({ nodeId: reviewItems.nodeId })
    .from(reviewItems)
    .where(
      and(
        inArray(reviewItems.nodeId, ids),
        or(isNull(reviewItems.gradedAt), gte(reviewItems.gradedAt, startOfToday(now))),
      ),
    );
  const busyIds = new Set(busy.map((b) => b.nodeId));
  return reviewable.filter((n) => !busyIds.has(n.id));
}

/** Susun pertanyaan review untuk node yang perlu diulang (satu panggilan AI untuk semuanya). */
export async function prepareReviewQuestions(): Promise<ActionResult<{ created: number }>> {
  await applyDueReviews(db);
  const candidates = (await reviewCandidates()).slice(0, REVIEW_BATCH);
  if (!candidates.length) return fail("Tidak ada node yang perlu disiapkan pertanyaannya sekarang.");

  const outcomeIds = candidates.flatMap((n) => n.outcomes.map((o) => o.id));
  // Kapan terakhir tiap capaian dicek (uji akhir atau review), dan pertanyaan sebelumnya.
  const [tested, reviewed] = await Promise.all([
    db
      .select({ outcomeId: testItems.outcomeId, question: testItems.question, at: testItems.gradedAt })
      .from(testItems)
      .where(and(inArray(testItems.outcomeId, outcomeIds), isNotNull(testItems.gradedAt)))
      .orderBy(desc(testItems.gradedAt)),
    db
      .select({ outcomeId: reviewItems.outcomeId, question: reviewItems.question, at: reviewItems.createdAt })
      .from(reviewItems)
      .where(inArray(reviewItems.outcomeId, outcomeIds))
      .orderBy(desc(reviewItems.createdAt)),
  ]);
  const history = [...tested, ...reviewed];

  const picks = candidates.map((n, i) => {
    const outcome = pickReviewOutcome(
      n.outcomes.map((o) => {
        const times = history.filter((h) => h.outcomeId === o.id && h.at).map((h) => h.at!.getTime());
        return { ...o, lastCheckedAt: times.length ? new Date(Math.max(...times)) : null };
      }),
    )!;
    const target: ReviewTarget = {
      number: i + 1,
      nodeTitle: n.title,
      statement: outcome.statement,
      bloom: outcome.bloom,
      passCriteria: outcome.passCriteria,
      previousQuestions: history.filter((h) => h.outcomeId === outcome.id).slice(0, 5).map((h) => h.question),
    };
    return { node: n, outcome, target };
  });

  const res = await withAI("review_soal", null, (ai, onUsage) =>
    ai.chatJSON(
      [{ role: "user", content: reviewWriterPrompt(picks.map((p) => p.target)) }],
      REVIEW_WRITER_SYSTEM,
      reviewQuestionsSchema,
      { onUsage },
    ),
  );
  if (!res.ok) return fail(res.error);

  // Aplikasi yang memutuskan: hanya nomor yang valid, satu pertanyaan per node.
  const rows = picks.flatMap((p) => {
    const q = res.value.questions.find((x) => x.number === p.target.number)?.question.trim();
    return q ? [{ nodeId: p.node.id, outcomeId: p.outcome.id, question: q }] : [];
  });
  if (!rows.length) return fail("AI tidak menghasilkan pertanyaan yang bisa dipakai. Coba lagi.");
  await db.insert(reviewItems).values(rows);
  return ok({ created: rows.length });
}

const answerSchema = z.object({
  itemId: z.uuid(),
  /** null = "Saya lupa": dinilai tidak lulus tanpa memanggil AI. */
  answer: z.string().trim().min(1, "Tulis jawabanmu dulu.").max(MAX_ANSWER_CHARS, "Jawaban terlalu panjang.").nullable(),
});

export type ReviewResult = { passed: boolean; feedback: string; statusChanged: boolean; nextReviewDays: number | null };

/** Nilai jawaban review, lalu terapkan aturan jadwal (SPEC §10). */
export async function answerReview(input: { itemId: string; answer: string | null }): Promise<ActionResult<ReviewResult>> {
  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Data tidak valid.");
  const { itemId, answer } = parsed.data;

  const item = await db.query.reviewItems.findFirst({ where: eq(reviewItems.id, itemId), with: { outcome: true } });
  if (!item) return fail("Pertanyaan review tidak ditemukan.");
  if (item.gradedAt) return fail("Pertanyaan ini sudah dinilai.");

  let grade: { passed: boolean; feedback: string; misconceptions: { description: string; correction: string }[] };
  if (answer === null) {
    grade = { passed: false, feedback: "Kamu menandai lupa. Baca lagi catatan node ini atau pelajari ulang bersama tutor.", misconceptions: [] };
  } else {
    const res = await withAI("review_nilai", item.nodeId, (ai, onUsage) =>
      ai.chatJSON(
        [
          {
            role: "user",
            content: reviewGraderPrompt({
              statement: item.outcome.statement,
              bloom: item.outcome.bloom,
              passCriteria: item.outcome.passCriteria,
              question: item.question,
              answer,
            }),
          },
        ],
        REVIEW_GRADER_SYSTEM,
        reviewGradeSchema,
        { onUsage },
      ),
    );
    if (!res.ok) return fail(res.error);
    grade = res.value;
  }

  const now = new Date();
  const result = await db.transaction(async (tx) => {
    // Klaim atomik: mencegah dinilai dua kali.
    const [claimed] = await tx
      .update(reviewItems)
      .set({ answer, passed: grade.passed, feedback: grade.feedback.trim(), gradedAt: now })
      .where(and(eq(reviewItems.id, itemId), isNull(reviewItems.gradedAt)))
      .returning({ id: reviewItems.id });
    if (!claimed) return null;

    const [node] = await tx
      .select({ status: nodes.status, interval: nodes.reviewIntervalDays })
      .from(nodes)
      .where(eq(nodes.id, item.nodeId))
      .for("update");
    const nodeOutcomes = await tx.select({ status: outcomes.status }).from(outcomes).where(eq(outcomes.nodeId, item.nodeId));

    let statusChanged = false;
    let nextReviewDays: number | null = null;
    if (grade.passed && canReview(node.status, nodeOutcomes)) {
      const schedule = scheduleOnMastered(node.status, node.interval, now);
      nextReviewDays = schedule.reviewIntervalDays;
      statusChanged = true;
      await tx.update(nodes).set({ status: "dikuasai", statusSource: "otomatis", ...schedule }).where(eq(nodes.id, item.nodeId));
      await tx.insert(nodeStatusChanges).values({
        nodeId: item.nodeId,
        fromStatus: node.status,
        toStatus: "dikuasai",
        source: "otomatis",
        reason: `Review lulus; review berikutnya ${nextReviewDays} hari lagi`,
      });
    } else if (!grade.passed && node.status === "perlu_diulang") {
      // Gagal: jadwal berikutnya mulai lagi dari awal.
      await tx.update(nodes).set({ reviewIntervalDays: null }).where(eq(nodes.id, item.nodeId));
    }

    if (grade.misconceptions.length) {
      await tx.insert(mistakes).values(
        grade.misconceptions.slice(0, 5).map((m) => ({
          nodeId: item.nodeId,
          outcomeId: item.outcomeId,
          description: m.description.trim(),
          correction: m.correction.trim(),
          source: "review" as const,
          reviewItemId: item.id,
        })),
      );
    }
    return { passed: grade.passed, feedback: grade.feedback.trim(), statusChanged, nextReviewDays };
  });
  if (!result) return fail("Pertanyaan ini sudah dinilai.");
  return ok(result);
}
