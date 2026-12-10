import "server-only";

import { asc, eq, gte, isNull, type SQL } from "drizzle-orm";
import { connection } from "next/server";

import { canReview } from "@/lib/roadmap/review-rules";
import { db, schema } from "@/server/db";
import { applyDueReviews } from "@/server/review-schedule";
import { reviewCandidates, startOfToday } from "@/server/review-service";

const { nodes, reviewItems } = schema;

export type ReviewItemView = {
  id: string;
  nodeId: string;
  nodeTitle: string;
  roadmapTitle: string;
  outcome: string;
  question: string;
  answer: string | null;
  passed: boolean | null;
  feedback: string | null;
  gradedAt: Date | null;
};

export type ReviewToday = {
  /** Pertanyaan yang menunggu dijawab. */
  open: ReviewItemView[];
  /** Sudah dijawab hari ini. */
  done: ReviewItemView[];
  /** Node yang bisa disiapkan pertanyaannya sekarang. */
  pending: { id: string; title: string }[];
  /** Perlu diulang tapi ada capaian belum lulus: jalannya uji akhir. */
  needsTest: { id: string; title: string; roadmapTitle: string }[];
  /** Jadwal review berikutnya (node dikuasai). */
  upcoming: { id: string; title: string; dueAt: Date }[];
};

async function itemViews(where: SQL) {
  const rows = await db.query.reviewItems.findMany({
    where,
    orderBy: [asc(reviewItems.createdAt)],
    with: { outcome: { columns: { statement: true } }, node: { columns: { title: true }, with: { roadmap: { columns: { title: true } } } } },
  });
  return rows.map(
    (r): ReviewItemView => ({
      id: r.id,
      nodeId: r.nodeId,
      nodeTitle: r.node.title,
      roadmapTitle: r.node.roadmap.title,
      outcome: r.outcome.statement,
      question: r.question,
      answer: r.answer,
      passed: r.passed,
      feedback: r.feedback,
      gradedAt: r.gradedAt,
    }),
  );
}

/** Daftar "Review hari ini" (SPEC §10). Jadwal jatuh tempo diterapkan dulu. */
export async function getReviewToday(): Promise<ReviewToday> {
  await connection();
  await applyDueReviews(db);
  const today = startOfToday();

  const [open, done, candidates, perluDiulang, upcoming] = await Promise.all([
    itemViews(isNull(reviewItems.gradedAt)),
    itemViews(gte(reviewItems.gradedAt, today)),
    reviewCandidates(),
    db.query.nodes.findMany({
      where: eq(nodes.status, "perlu_diulang"),
      columns: { id: true, title: true, status: true },
      with: { outcomes: { columns: { status: true } }, roadmap: { columns: { title: true } } },
    }),
    db
      .select({ id: nodes.id, title: nodes.title, dueAt: nodes.reviewDueAt })
      .from(nodes)
      .where(eq(nodes.status, "dikuasai"))
      .orderBy(asc(nodes.reviewDueAt))
      .limit(8),
  ]);

  return {
    open,
    done: done.toSorted((a, b) => (b.gradedAt?.getTime() ?? 0) - (a.gradedAt?.getTime() ?? 0)),
    pending: candidates.map((c) => ({ id: c.id, title: c.title })),
    needsTest: perluDiulang
      .filter((n) => !canReview(n.status, n.outcomes))
      .map((n) => ({ id: n.id, title: n.title, roadmapTitle: n.roadmap.title })),
    upcoming: upcoming.filter((u): u is typeof u & { dueAt: Date } => u.dueAt !== null),
  };
}

/** Jumlah node yang menunggu review (untuk beranda & sidebar). */
export async function countReviewDue(): Promise<number> {
  await connection();
  await applyDueReviews(db);
  const [rows, open] = await Promise.all([
    reviewCandidates(),
    db.selectDistinct({ nodeId: reviewItems.nodeId }).from(reviewItems).where(isNull(reviewItems.gradedAt)),
  ]);
  return new Set([...rows.map((r) => r.id), ...open.map((o) => o.nodeId)]).size;
}
