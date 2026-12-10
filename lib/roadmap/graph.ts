/** Satu sisi graf prasyarat: `nodeId` membutuhkan `prerequisiteId`. */
export type PrereqEdge = { nodeId: string; prerequisiteId: string };

/**
 * Cari siklus prasyarat (A butuh B, B butuh A). Mengembalikan jalur siklusnya,
 * mis. ["a", "b", "a"], atau null bila tidak ada.
 */
export function findCycle(nodeIds: readonly string[], edges: readonly PrereqEdge[]): string[] | null {
  const deps = new Map<string, string[]>();
  for (const id of nodeIds) deps.set(id, []);
  for (const e of edges) {
    if (!deps.has(e.nodeId)) deps.set(e.nodeId, []);
    deps.get(e.nodeId)!.push(e.prerequisiteId);
  }

  // 0 = belum dikunjungi, 1 = sedang di jalur DFS, 2 = selesai
  const state = new Map<string, 0 | 1 | 2>();
  const path: string[] = [];

  const visit = (id: string): string[] | null => {
    state.set(id, 1);
    path.push(id);
    for (const next of deps.get(id) ?? []) {
      const s = state.get(next) ?? 0;
      if (s === 1) return [...path.slice(path.indexOf(next)), next];
      if (s === 0) {
        const found = visit(next);
        if (found) return found;
      }
    }
    path.pop();
    state.set(id, 2);
    return null;
  };

  for (const id of deps.keys()) {
    if ((state.get(id) ?? 0) === 0) {
      const found = visit(id);
      if (found) return found;
    }
  }
  return null;
}
