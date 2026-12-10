/**
 * Terapkan jadwal mengulang (SPEC §10): node Dikuasai yang sudah jatuh tempo menjadi Perlu diulang.
 * Tanpa "server-only" dan menerima `db`, supaya bisa dijalankan dari instrumentation (timer per jam)
 * maupun dari query halaman. Aman dijalankan berulang.
 */
import { and, eq, lte } from "drizzle-orm";

import * as schema from "./db/schema";
import type { DB } from "./roadmap-store";

const { nodes, nodeStatusChanges } = schema;

export async function applyDueReviews(db: DB, now = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    const due = await tx
      .update(nodes)
      .set({ status: "perlu_diulang", statusSource: "otomatis" })
      .where(and(eq(nodes.status, "dikuasai"), lte(nodes.reviewDueAt, now)))
      .returning({ id: nodes.id, interval: nodes.reviewIntervalDays });
    if (due.length) {
      await tx.insert(nodeStatusChanges).values(
        due.map((n) => ({
          nodeId: n.id,
          fromStatus: "dikuasai" as const,
          toStatus: "perlu_diulang" as const,
          source: "otomatis" as const,
          reason: `Jadwal review: ${n.interval ?? 14} hari sejak dikuasai`,
        })),
      );
    }
    return due.length;
  });
}
