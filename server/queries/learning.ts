import "server-only";

import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { db, schema } from "@/server/db";
import { loadNodeMemory, type NodeMemory } from "@/server/memory";

const { testAttempts, testItems } = schema;
const isUuid = (id: string) => z.uuid().safeParse(id).success;

export async function getNodeMemory(nodeId: string, outcomeIds: string[]): Promise<NodeMemory> {
  await connection();
  if (!isUuid(nodeId)) return { sections: [], mistakes: [] };
  return loadNodeMemory(nodeId, outcomeIds);
}

export type TestListItem = {
  id: string;
  state: "berlangsung" | "selesai" | "dibatalkan";
  createdAt: Date;
  finishedAt: Date | null;
  passed: number;
  total: number;
};

/** Riwayat uji akhir node, terbaru dulu (tanpa yang dibatalkan). */
export async function listNodeTests(nodeId: string): Promise<TestListItem[]> {
  await connection();
  if (!isUuid(nodeId)) return [];
  const attempts = await db.query.testAttempts.findMany({
    where: and(eq(testAttempts.nodeId, nodeId), inArray(testAttempts.state, ["berlangsung", "selesai"])),
    orderBy: [desc(testAttempts.createdAt)],
    with: { items: { columns: { passed: true } } },
  });
  return attempts.map((a) => ({
    id: a.id,
    state: a.state,
    createdAt: a.createdAt,
    finishedAt: a.finishedAt,
    passed: a.items.filter((i) => i.passed).length,
    total: a.items.length,
  }));
}

export type OutcomeEvidence = { attemptId: string; passed: boolean; hinted: boolean; gradedAt: Date };

/** Bukti penilaian terbaru per capaian (outcomeId → bukti). */
export async function getLatestEvidence(outcomeIds: string[]): Promise<Record<string, OutcomeEvidence>> {
  await connection();
  if (!outcomeIds.length) return {};
  const rows = await db
    .select({
      outcomeId: testItems.outcomeId,
      attemptId: testItems.attemptId,
      passed: testItems.passed,
      hint: testItems.hint,
      gradedAt: testItems.gradedAt,
    })
    .from(testItems)
    .where(and(inArray(testItems.outcomeId, outcomeIds), isNotNull(testItems.gradedAt)))
    .orderBy(desc(testItems.gradedAt));
  const out: Record<string, OutcomeEvidence> = {};
  for (const r of rows) {
    if (out[r.outcomeId] || !r.gradedAt) continue;
    out[r.outcomeId] = { attemptId: r.attemptId, passed: !!r.passed, hinted: !!r.hint, gradedAt: r.gradedAt };
  }
  return out;
}

/** Satu percobaan uji beserta soal, jawaban, penilaian, dan kesalahan yang ditemukan. */
export async function getTestAttempt(id: string) {
  await connection();
  if (!isUuid(id)) return null;
  const attempt = await db.query.testAttempts.findFirst({
    where: eq(testAttempts.id, id),
    with: {
      node: { columns: { id: true, title: true, status: true } },
      items: { orderBy: [asc(testItems.position)], with: { outcome: true } },
    },
  });
  if (!attempt) return null;
  const itemIds = attempt.items.map((i) => i.id);
  const found = itemIds.length
    ? await db
        .select()
        .from(schema.mistakes)
        .where(inArray(schema.mistakes.testItemId, itemIds))
        .orderBy(asc(schema.mistakes.createdAt))
    : [];
  return { ...attempt, mistakes: found };
}

/** Uji yang sedang berlangsung untuk node (untuk tombol "Lanjutkan uji"). */
export async function getOpenTest(nodeId: string) {
  await connection();
  if (!isUuid(nodeId)) return null;
  const [row] = await db
    .select({ id: testAttempts.id })
    .from(testAttempts)
    .where(and(eq(testAttempts.nodeId, nodeId), eq(testAttempts.state, "berlangsung")))
    .limit(1);
  return row ?? null;
}
