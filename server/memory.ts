import "server-only";

import { and, asc, desc, eq, inArray } from "drizzle-orm";

import type { MistakeSource, MistakeStatus } from "@/lib/roadmap/constants";
import { db, schema } from "@/server/db";

const { noteSections, mistakes } = schema;

export type NoteSectionView = {
  id: string;
  outcomeId: string | null;
  /** Nomor capaian (1-based), 0 = Umum. */
  number: number;
  content: string;
  aiAdditions: string | null;
  editedByUser: boolean;
  updatedAt: Date;
};

export type MistakeView = {
  id: string;
  outcomeId: string | null;
  number: number | null;
  description: string;
  correction: string;
  status: MistakeStatus;
  source: MistakeSource;
  sessionId: string | null;
  testItemId: string | null;
  resolvedEvidence: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
};

export type NodeMemory = { sections: NoteSectionView[]; mistakes: MistakeView[] };

/**
 * Catatan & kesalahan sebuah node. `outcomeIds` = id capaian node berurutan (untuk nomor capaian).
 * Tanpa connection(): dipakai Server Component (lewat queries) maupun route handler / Server Action.
 */
export async function loadNodeMemory(nodeId: string, outcomeIds: string[]): Promise<NodeMemory> {
  const numberOf = (id: string | null) => (id ? outcomeIds.indexOf(id) + 1 || null : null);
  const [sectionRows, mistakeRows] = await Promise.all([
    db.select().from(noteSections).where(eq(noteSections.nodeId, nodeId)),
    db.select().from(mistakes).where(eq(mistakes.nodeId, nodeId)).orderBy(asc(mistakes.status), desc(mistakes.createdAt)),
  ]);
  const sections = sectionRows
    .map((s) => ({
      id: s.id,
      outcomeId: s.outcomeId,
      number: numberOf(s.outcomeId) ?? 0,
      content: s.content,
      aiAdditions: s.aiAdditions,
      editedByUser: s.editedByUser,
      updatedAt: s.updatedAt,
    }))
    .sort((a, b) => (a.number || 99) - (b.number || 99));
  return {
    sections,
    mistakes: mistakeRows.map((m) => ({
      id: m.id,
      outcomeId: m.outcomeId,
      number: numberOf(m.outcomeId),
      description: m.description,
      correction: m.correction,
      status: m.status,
      source: m.source,
      sessionId: m.sessionId,
      testItemId: m.testItemId,
      resolvedEvidence: m.resolvedEvidence,
      resolvedAt: m.resolvedAt,
      createdAt: m.createdAt,
    })),
  };
}

/** Catatan beberapa node sekaligus (untuk konteks prasyarat). */
export async function loadNotesForNodes(nodeIds: string[]) {
  if (!nodeIds.length) return [];
  return db
    .select({ nodeId: noteSections.nodeId, content: noteSections.content, aiAdditions: noteSections.aiAdditions })
    .from(noteSections)
    .where(and(inArray(noteSections.nodeId, nodeIds)));
}
