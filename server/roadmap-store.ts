/**
 * Operasi tulis roadmap yang dipakai Server Actions maupun script CLI.
 * Sengaja tanpa "server-only" dan menerima `db` sebagai parameter,
 * supaya bisa dijalankan dari `scripts/` dengan koneksi sendiri.
 */
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

import type { NodeStatus } from "../lib/roadmap/constants";
import type { RoadmapFile } from "../lib/roadmap/format";
import { reviewFieldsForTransition } from "../lib/roadmap/review-rules";
import * as schema from "./db/schema";

export type DB = PostgresJsDatabase<typeof schema>;

/** Simpan roadmap dari berkas yang sudah divalidasi. Semua dalam satu transaksi. Mengembalikan id roadmap. */
export async function insertRoadmapFile(db: DB, file: RoadmapFile): Promise<string> {
  const r = file.roadmap;
  return db.transaction(async (tx) => {
    const [roadmap] = await tx
      .insert(schema.roadmaps)
      .values({ title: r.title, goal: r.goal, finalOutcomes: r.finalOutcomes, mode: r.mode, state: "aktif" })
      .returning({ id: schema.roadmaps.id });

    const idByKey = new Map<string, string>();
    for (const [pi, phase] of r.phases.entries()) {
      const [p] = await tx
        .insert(schema.phases)
        .values({ roadmapId: roadmap.id, title: phase.title, description: phase.description, position: pi })
        .returning({ id: schema.phases.id });

      const inserted = await tx
        .insert(schema.nodes)
        .values(
          phase.nodes.map((n, ni) => ({
            roadmapId: roadmap.id,
            phaseId: p.id,
            key: n.key,
            title: n.title,
            summary: n.summary,
            practice: n.practice,
            estimateMinutes: n.estimateMinutes ?? null,
            position: ni,
          })),
        )
        .returning({ id: schema.nodes.id, key: schema.nodes.key });
      for (const n of inserted) idByKey.set(n.key, n.id);
    }

    const allNodes = r.phases.flatMap((p) => p.nodes);
    const outcomes = allNodes.flatMap((n) =>
      n.outcomes.map((o, oi) => ({
        nodeId: idByKey.get(n.key)!,
        statement: o.statement,
        bloom: o.bloom,
        passCriteria: o.passCriteria,
        position: oi,
      })),
    );
    if (outcomes.length) await tx.insert(schema.outcomes).values(outcomes);

    const prereqs = allNodes.flatMap((n) =>
      n.prerequisites.map((p) => ({ nodeId: idByKey.get(n.key)!, prerequisiteId: idByKey.get(p)! })),
    );
    if (prereqs.length) await tx.insert(schema.nodePrerequisites).values(prereqs);

    return roadmap.id;
  });
}

export type ManualStatusResult = { ok: true; roadmapId: string } | { ok: false; error: string };

/** Ubah status node secara manual. Alasan wajib dan tercatat di riwayat (SPEC §7). */
export async function changeNodeStatusManual(
  db: DB,
  nodeId: string,
  to: NodeStatus,
  reason: string,
): Promise<ManualStatusResult> {
  const why = reason.trim();
  if (!why) return { ok: false, error: "Tulis alasan perubahan status." };

  return db.transaction(async (tx) => {
    const [node] = await tx
      .select({ status: schema.nodes.status, roadmapId: schema.nodes.roadmapId, reviewIntervalDays: schema.nodes.reviewIntervalDays })
      .from(schema.nodes)
      .where(eq(schema.nodes.id, nodeId))
      .for("update");
    if (!node) return { ok: false, error: "Node tidak ditemukan." };
    if (node.status === to) return { ok: false, error: "Status node sudah seperti itu." };

    await tx
      .update(schema.nodes)
      .set({ status: to, statusSource: "manual", ...reviewFieldsForTransition(node.status, to, node.reviewIntervalDays, new Date()) })
      .where(eq(schema.nodes.id, nodeId));
    await tx.insert(schema.nodeStatusChanges).values({ nodeId, fromStatus: node.status, toStatus: to, source: "manual", reason: why });
    return { ok: true, roadmapId: node.roadmapId };
  });
}
