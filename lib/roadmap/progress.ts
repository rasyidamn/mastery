import type { NodeStatus, OutcomeStatus } from "./constants";

export type Progress = { done: number; total: number };

/** Node dikuasai / total node. "Perlu diulang" tidak dihitung dikuasai. */
export function nodeProgress(nodes: readonly { status: NodeStatus }[]): Progress {
  return { done: nodes.filter((n) => n.status === "dikuasai").length, total: nodes.length };
}

/** Capaian lulus / total capaian. */
export function outcomeProgress(outcomes: readonly { status: OutcomeStatus }[]): Progress {
  return { done: outcomes.filter((o) => o.status === "lulus").length, total: outcomes.length };
}

export function percent({ done, total }: Progress): number {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}
