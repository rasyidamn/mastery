import "server-only";

import { asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { db, schema } from "@/server/db";

const { roadmaps, phases, nodes, notes, testAttempts, testItems } = schema;

export type NoteRoadmap = { id: string; title: string; notes: number; nodes: number; updatedAt: Date | null };

/** Menu Catatan tingkat 1 (SPEC §8): roadmap yang tidak diarsip, dengan jumlah catatan dan node bercatatan. */
export async function getNoteRoadmaps(): Promise<NoteRoadmap[]> {
  await connection();
  const rows = await db
    .select({
      id: roadmaps.id,
      title: roadmaps.title,
      notes: sql<number>`count(${notes.id})::int`,
      nodes: sql<number>`count(distinct ${notes.nodeId})::int`,
      updatedAt: sql<Date | null>`max(${notes.updatedAt})`,
    })
    .from(roadmaps)
    .leftJoin(nodes, eq(nodes.roadmapId, roadmaps.id))
    .leftJoin(notes, eq(notes.nodeId, nodes.id))
    .where(ne(roadmaps.state, "arsip"))
    .groupBy(roadmaps.id)
    .orderBy(asc(roadmaps.createdAt));
  return rows.map((r) => ({ ...r, updatedAt: r.updatedAt ? new Date(r.updatedAt) : null }));
}

export type RoadmapNotes = {
  id: string;
  title: string;
  phases: {
    id: string;
    title: string;
    /** Nomor fase (1-based) di roadmap. */
    number: number;
    nodes: { id: string; title: string; status: schema.Node["status"]; notes: number; updatedAt: Date; activeMistakes: number }[];
  }[];
};

/** Menu Catatan tingkat 2: node yang punya catatan saja, per fase. Fase tanpa catatan tidak ikut. */
export async function getRoadmapNotes(roadmapId: string): Promise<RoadmapNotes | null> {
  await connection();
  if (!z.uuid().safeParse(roadmapId).success) return null;
  const roadmap = await db.query.roadmaps.findFirst({ where: eq(roadmaps.id, roadmapId), columns: { id: true, title: true } });
  if (!roadmap) return null;
  const [phaseRows, nodeRows] = await Promise.all([
    db.select({ id: phases.id, title: phases.title }).from(phases).where(eq(phases.roadmapId, roadmapId)).orderBy(asc(phases.position)),
    db
      .select({
        id: nodes.id,
        title: nodes.title,
        status: nodes.status,
        phaseId: nodes.phaseId,
        notes: sql<number>`count(${notes.id})::int`,
        updatedAt: sql<Date>`max(${notes.updatedAt})`,
        activeMistakes: sql<number>`(select count(*)::int from mistakes m where m.node_id = ${nodes.id} and m.status = 'aktif')`,
      })
      .from(nodes)
      .innerJoin(notes, eq(notes.nodeId, nodes.id))
      .where(eq(nodes.roadmapId, roadmapId))
      .groupBy(nodes.id)
      .orderBy(asc(nodes.position)),
  ]);
  return {
    ...roadmap,
    phases: phaseRows
      .map((p, i) => ({
        id: p.id,
        title: p.title,
        number: i + 1,
        nodes: nodeRows
          .filter((n) => n.phaseId === p.id)
          .map((n) => ({ id: n.id, title: n.title, status: n.status, notes: n.notes, updatedAt: new Date(n.updatedAt), activeMistakes: n.activeMistakes })),
      }))
      .filter((p) => p.nodes.length),
  };
}

export type EvidenceRow = {
  id: string;
  finishedAt: Date;
  nodeId: string;
  nodeTitle: string;
  roadmapTitle: string;
  passed: number;
  total: number;
  hinted: number;
};

/** Riwayat uji akhir yang sudah dinilai (bukti penilaian), terbaru dulu. */
export async function listEvidence(limit = 200): Promise<EvidenceRow[]> {
  await connection();
  const attempts = await db
    .select({
      id: testAttempts.id,
      finishedAt: testAttempts.finishedAt,
      nodeId: nodes.id,
      nodeTitle: nodes.title,
      roadmapTitle: roadmaps.title,
    })
    .from(testAttempts)
    .innerJoin(nodes, eq(nodes.id, testAttempts.nodeId))
    .innerJoin(roadmaps, eq(roadmaps.id, nodes.roadmapId))
    .where(eq(testAttempts.state, "selesai"))
    .orderBy(desc(testAttempts.finishedAt))
    .limit(limit);
  if (!attempts.length) return [];
  const items = await db
    .select({ attemptId: testItems.attemptId, passed: testItems.passed, hint: testItems.hint })
    .from(testItems)
    .where(inArray(testItems.attemptId, attempts.map((a) => a.id)));
  return attempts.map((a) => {
    const mine = items.filter((i) => i.attemptId === a.id);
    return {
      ...a,
      finishedAt: a.finishedAt ?? new Date(0),
      passed: mine.filter((i) => i.passed).length,
      total: mine.length,
      hinted: mine.filter((i) => i.hint).length,
    };
  });
}
