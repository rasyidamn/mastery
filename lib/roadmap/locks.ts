import { PREREQ_SATISFIED, type NodeStatus, type RoadmapMode } from "./constants";
import type { PrereqEdge } from "./graph";

export type NodeAccess = {
  /** Terkunci: hanya terjadi di mode berurutan. */
  locked: boolean;
  /** Prasyarat yang belum dikuasai (untuk gembok di mode berurutan, peringatan di mode bebas). */
  unmetPrereqs: string[];
  /** Prasyarat yang terpenuhi tetapi berstatus "Perlu diulang" (peringatan saja). */
  reviewPrereqs: string[];
};

/**
 * Aturan kunci node (SPEC §3.2):
 * - Hanya prasyarat yang mengunci; fase tidak.
 * - Prasyarat terpenuhi bila statusnya Dikuasai atau Perlu diulang.
 * - Mode berurutan: node terkunci bila ada prasyarat yang belum terpenuhi.
 * - Mode bebas: tidak ada yang terkunci; prasyarat yang belum terpenuhi tetap dilaporkan.
 */
export function computeAccess(
  mode: RoadmapMode,
  nodes: readonly { id: string; status: NodeStatus }[],
  edges: readonly PrereqEdge[],
): Map<string, NodeAccess> {
  const statusById = new Map(nodes.map((n) => [n.id, n.status]));
  const result = new Map<string, NodeAccess>();
  for (const n of nodes) result.set(n.id, { locked: false, unmetPrereqs: [], reviewPrereqs: [] });

  for (const e of edges) {
    const access = result.get(e.nodeId);
    const prereqStatus = statusById.get(e.prerequisiteId);
    if (!access || !prereqStatus) continue;
    if (!PREREQ_SATISFIED.includes(prereqStatus)) access.unmetPrereqs.push(e.prerequisiteId);
    else if (prereqStatus === "perlu_diulang") access.reviewPrereqs.push(e.prerequisiteId);
  }

  if (mode === "berurutan") {
    for (const access of result.values()) access.locked = access.unmetPrereqs.length > 0;
  }
  return result;
}
