import "server-only";

import { asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { connection } from "next/server";

import { db, schema } from "@/server/db";

const { roadmaps, phases, nodes, testAttempts, testItems } = schema;

export type NotesIndex = {
  id: string;
  title: string;
  phases: {
    id: string;
    title: string;
    nodes: { id: string; title: string; status: schema.Node["status"]; sections: number; updatedAt: Date | null; activeMistakes: number }[];
  }[];
}[];

/** Indeks catatan (SPEC §8, §11): semua node per roadmap & fase, dengan jumlah bagian catatan dan kesalahan aktif. */
export async function getNotesIndex(): Promise<NotesIndex> {
  await connection();
  const rows = await db
    .select({
      roadmapId: roadmaps.id,
      roadmapTitle: roadmaps.title,
      phaseId: phases.id,
      phaseTitle: phases.title,
      phasePos: phases.position,
      nodeId: nodes.id,
      nodeTitle: nodes.title,
      nodeStatus: nodes.status,
      nodePos: nodes.position,
      sections: sql<number>`(select count(*)::int from note_sections s where s.node_id = ${nodes.id} and (length(trim(s.content)) > 0 or length(trim(coalesce(s.ai_additions, ''))) > 0))`,
      updatedAt: sql<Date | null>`(select max(s.updated_at) from note_sections s where s.node_id = ${nodes.id})`,
      activeMistakes: sql<number>`(select count(*)::int from mistakes m where m.node_id = ${nodes.id} and m.status = 'aktif')`,
    })
    .from(nodes)
    .innerJoin(phases, eq(phases.id, nodes.phaseId))
    .innerJoin(roadmaps, eq(roadmaps.id, nodes.roadmapId))
    .where(ne(roadmaps.state, "arsip"))
    .orderBy(asc(roadmaps.createdAt), asc(phases.position), asc(nodes.position));

  const out: NotesIndex = [];
  for (const r of rows) {
    let rm = out.find((x) => x.id === r.roadmapId);
    if (!rm) out.push((rm = { id: r.roadmapId, title: r.roadmapTitle, phases: [] }));
    let ph = rm.phases.find((x) => x.id === r.phaseId);
    if (!ph) rm.phases.push((ph = { id: r.phaseId, title: r.phaseTitle, nodes: [] }));
    ph.nodes.push({
      id: r.nodeId,
      title: r.nodeTitle,
      status: r.nodeStatus,
      sections: r.sections,
      updatedAt: r.updatedAt ? new Date(r.updatedAt) : null,
      activeMistakes: r.activeMistakes,
    });
  }
  return out;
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
