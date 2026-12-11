import "server-only";

import { asc, desc, eq, inArray } from "drizzle-orm";

import type { MistakeSource, MistakeStatus } from "@/lib/roadmap/constants";
import { db, schema } from "@/server/db";

const { notes, mistakes } = schema;

export type NoteView = {
  id: string;
  outcomeId: string | null;
  /** Nomor capaian (1-based), null = umum. */
  number: number | null;
  title: string;
  content: string;
  excerpt: string;
  sessionId: string | null;
  createdAt: Date;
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

export type NodeMemory = { notes: NoteView[]; mistakes: MistakeView[] };

/**
 * Catatan & kesalahan sebuah node. `outcomeIds` = id capaian node berurutan (untuk nomor capaian).
 * Tanpa connection(): dipakai Server Component (lewat queries) maupun route handler / Server Action.
 */
export async function loadNodeMemory(nodeId: string, outcomeIds: string[]): Promise<NodeMemory> {
  const numberOf = (id: string | null) => (id ? outcomeIds.indexOf(id) + 1 || null : null);
  const [noteRows, mistakeRows] = await Promise.all([
    db.select().from(notes).where(eq(notes.nodeId, nodeId)).orderBy(asc(notes.createdAt)),
    db.select().from(mistakes).where(eq(mistakes.nodeId, nodeId)).orderBy(asc(mistakes.status), desc(mistakes.createdAt)),
  ]);
  return {
    notes: noteRows.map((n) => ({
      id: n.id,
      outcomeId: n.outcomeId,
      number: numberOf(n.outcomeId),
      title: n.title,
      content: n.content,
      excerpt: n.excerpt,
      sessionId: n.sessionId,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    })),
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
    .select({ nodeId: notes.nodeId, title: notes.title, content: notes.content })
    .from(notes)
    .where(inArray(notes.nodeId, nodeIds))
    .orderBy(asc(notes.createdAt));
}
