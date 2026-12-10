import "server-only";

import { asc, desc, eq, inArray, ne } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import type { BloomLevel, NodeStatus, OutcomeStatus, RoadmapMode, RoadmapState, StatusSource } from "@/lib/roadmap/constants";
import type { PrereqEdge } from "@/lib/roadmap/graph";
import { computeAccess, type NodeAccess } from "@/lib/roadmap/locks";
import { nodeProgress, outcomeProgress, type Progress } from "@/lib/roadmap/progress";
import { db, schema } from "@/server/db";

const { roadmaps, phases, nodes, outcomes, nodePrerequisites, nodeStatusChanges } = schema;

const isUuid = (id: string) => z.uuid().safeParse(id).success;

export type RoadmapListItem = {
  id: string;
  title: string;
  goal: string;
  mode: RoadmapMode;
  state: RoadmapState;
  progress: Progress;
  inProgress: number;
  updatedAt: Date;
};

/** Daftar roadmap (yang diarsipkan tidak ikut) beserta progresnya. */
export async function listRoadmaps(): Promise<RoadmapListItem[]> {
  await connection();
  const rows = await db.select().from(roadmaps).where(ne(roadmaps.state, "arsip")).orderBy(desc(roadmaps.updatedAt));
  if (!rows.length) return [];
  const statuses = await db
    .select({ roadmapId: nodes.roadmapId, status: nodes.status })
    .from(nodes)
    .where(inArray(nodes.roadmapId, rows.map((r) => r.id)));
  return rows.map((r) => {
    const own = statuses.filter((s) => s.roadmapId === r.id);
    return {
      id: r.id,
      title: r.title,
      goal: r.goal,
      mode: r.mode,
      state: r.state,
      progress: nodeProgress(own),
      inProgress: own.filter((s) => s.status === "sedang_dipelajari").length,
      updatedAt: r.updatedAt,
    };
  });
}

export type OutcomeView = {
  id: string;
  statement: string;
  bloom: BloomLevel;
  passCriteria: string;
  status: OutcomeStatus;
};

export type NodeView = {
  id: string;
  key: string;
  phaseId: string;
  title: string;
  summary: string;
  practice: string;
  estimateMinutes: number | null;
  status: NodeStatus;
  statusSource: StatusSource;
  /** Jadwal review berikutnya (hanya bermakna untuk node Dikuasai). */
  reviewDueAt: Date | null;
  prerequisiteIds: string[];
  outcomes: OutcomeView[];
  outcomeProgress: Progress;
  access: NodeAccess;
};

export type RoadmapDetail = {
  id: string;
  title: string;
  goal: string;
  finalOutcomes: string[];
  mode: RoadmapMode;
  state: RoadmapState;
  progress: Progress;
  phases: { id: string; title: string; description: string; nodes: NodeView[] }[];
  /** Semua node berdasarkan id, untuk mencari judul prasyarat. */
  nodesById: Record<string, NodeView>;
};

/** Roadmap lengkap: fase, node (dengan capaian, prasyarat, dan status kunci). */
export async function getRoadmap(id: string): Promise<RoadmapDetail | null> {
  await connection();
  return loadRoadmap(id);
}

/** Sama dengan getRoadmap, tanpa connection(): untuk route handler dan Server Action. */
export async function loadRoadmap(id: string): Promise<RoadmapDetail | null> {
  if (!isUuid(id)) return null;
  const [roadmap] = await db.select().from(roadmaps).where(eq(roadmaps.id, id));
  if (!roadmap) return null;

  const [phaseRows, nodeRows, outcomeRows, edges] = await Promise.all([
    db.select().from(phases).where(eq(phases.roadmapId, id)).orderBy(asc(phases.position)),
    db.select().from(nodes).where(eq(nodes.roadmapId, id)).orderBy(asc(nodes.position)),
    db
      .select({
        id: outcomes.id,
        nodeId: outcomes.nodeId,
        statement: outcomes.statement,
        bloom: outcomes.bloom,
        passCriteria: outcomes.passCriteria,
        status: outcomes.status,
      })
      .from(outcomes)
      .innerJoin(nodes, eq(nodes.id, outcomes.nodeId))
      .where(eq(nodes.roadmapId, id))
      .orderBy(asc(outcomes.position)),
    db
      .select({ nodeId: nodePrerequisites.nodeId, prerequisiteId: nodePrerequisites.prerequisiteId })
      .from(nodePrerequisites)
      .innerJoin(nodes, eq(nodes.id, nodePrerequisites.nodeId))
      .where(eq(nodes.roadmapId, id)),
  ]);

  const access = computeAccess(roadmap.mode, nodeRows, edges satisfies PrereqEdge[]);
  const nodesById: Record<string, NodeView> = {};
  for (const n of nodeRows) {
    const own: OutcomeView[] = outcomeRows
      .filter((o) => o.nodeId === n.id)
      .map((o) => ({ id: o.id, statement: o.statement, bloom: o.bloom, passCriteria: o.passCriteria, status: o.status }));
    nodesById[n.id] = {
      id: n.id,
      key: n.key,
      phaseId: n.phaseId,
      title: n.title,
      summary: n.summary,
      practice: n.practice,
      estimateMinutes: n.estimateMinutes,
      status: n.status,
      statusSource: n.statusSource,
      reviewDueAt: n.reviewDueAt,
      prerequisiteIds: edges.filter((e) => e.nodeId === n.id).map((e) => e.prerequisiteId),
      outcomes: own,
      outcomeProgress: outcomeProgress(own),
      access: access.get(n.id)!,
    };
  }

  return {
    id: roadmap.id,
    title: roadmap.title,
    goal: roadmap.goal,
    finalOutcomes: roadmap.finalOutcomes,
    mode: roadmap.mode,
    state: roadmap.state,
    progress: nodeProgress(nodeRows),
    phases: phaseRows.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      nodes: nodeRows.filter((n) => n.phaseId === p.id).map((n) => nodesById[n.id]),
    })),
    nodesById,
  };
}

/** Cari roadmap pemilik sebuah node (untuk halaman node). */
export async function getNodeRoadmapId(nodeId: string): Promise<string | null> {
  await connection();
  if (!isUuid(nodeId)) return null;
  const [row] = await db.select({ roadmapId: nodes.roadmapId }).from(nodes).where(eq(nodes.id, nodeId));
  return row?.roadmapId ?? null;
}

export type StatusChangeView = {
  id: string;
  fromStatus: NodeStatus;
  toStatus: NodeStatus;
  source: StatusSource;
  reason: string | null;
  createdAt: Date;
};

export async function getStatusHistory(nodeId: string): Promise<StatusChangeView[]> {
  await connection();
  if (!isUuid(nodeId)) return [];
  return db
    .select({
      id: nodeStatusChanges.id,
      fromStatus: nodeStatusChanges.fromStatus,
      toStatus: nodeStatusChanges.toStatus,
      source: nodeStatusChanges.source,
      reason: nodeStatusChanges.reason,
      createdAt: nodeStatusChanges.createdAt,
    })
    .from(nodeStatusChanges)
    .where(eq(nodeStatusChanges.nodeId, nodeId))
    .orderBy(desc(nodeStatusChanges.createdAt));
}
