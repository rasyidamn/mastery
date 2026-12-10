import type { NodeStatus, OutcomeStatus } from "./constants";
import type { RoadmapFile } from "./format";

/**
 * Roadmap yang sedang diedit: format berkas roadmap + id & status dari database (bila sudah ada),
 * supaya progres, sesi, catatan, dan bukti tetap melekat saat judul/key/urutan diubah.
 */
type FileNode = RoadmapFile["roadmap"]["phases"][number]["nodes"][number];
type FileOutcome = FileNode["outcomes"][number];

export type EditableOutcome = FileOutcome & { id?: string; status?: OutcomeStatus };
export type EditableNode = Omit<FileNode, "outcomes"> & { id?: string; status?: NodeStatus; outcomes: EditableOutcome[] };
export type EditablePhase = Omit<RoadmapFile["roadmap"]["phases"][number], "nodes"> & { nodes: EditableNode[] };
export type EditableFile = Omit<RoadmapFile, "roadmap"> & {
  roadmap: Omit<RoadmapFile["roadmap"], "phases"> & { phases: EditablePhase[] };
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ");

/** Capaian lulus yang isinya berubah: buktinya tidak lagi membuktikan capaian baru, jadi kembali Belum. */
export function outcomeContentChanged(before: EditableOutcome, after: EditableOutcome): boolean {
  return norm(before.statement) !== norm(after.statement) || before.bloom !== after.bloom || norm(before.passCriteria) !== norm(after.passCriteria);
}

export type EditImpact = {
  /** Node lama yang dihapus beserta statusnya (sesi, uji, catatan ikut terhapus). */
  removedNodes: { title: string; status: NodeStatus }[];
  /** Jumlah capaian lama yang dihapus (bukti ujinya ikut terhapus). */
  removedOutcomes: number;
  /** Capaian lulus yang isinya berubah → kembali Belum. */
  resetOutcomes: { node: string; statement: string }[];
  /** Node yang sudah dikuasai/perlu diulang mendapat capaian baru. */
  nodesWithNewOutcomes: string[];
};

/** Dampak perubahan terhadap progres, untuk ditampilkan sebelum disimpan. */
export function computeEditImpact(before: EditableFile, after: EditableFile): EditImpact {
  const beforeNodes = before.roadmap.phases.flatMap((p) => p.nodes).filter((n) => n.id);
  const afterNodes = after.roadmap.phases.flatMap((p) => p.nodes);
  const afterById = new Map(afterNodes.filter((n) => n.id).map((n) => [n.id!, n]));

  const impact: EditImpact = { removedNodes: [], removedOutcomes: 0, resetOutcomes: [], nodesWithNewOutcomes: [] };
  for (const b of beforeNodes) {
    const a = afterById.get(b.id!);
    if (!a) {
      impact.removedNodes.push({ title: b.title, status: b.status ?? "belum_mulai" });
      continue;
    }
    const afterOutcomes = new Map(a.outcomes.filter((o) => o.id).map((o) => [o.id!, o]));
    for (const bo of b.outcomes) {
      if (!bo.id) continue;
      const ao = afterOutcomes.get(bo.id);
      if (!ao) impact.removedOutcomes++;
      else if (bo.status === "lulus" && outcomeContentChanged(bo, ao)) impact.resetOutcomes.push({ node: a.title, statement: ao.statement });
    }
    if ((b.status === "dikuasai" || b.status === "perlu_diulang") && a.outcomes.some((o) => !o.id)) {
      impact.nodesWithNewOutcomes.push(a.title);
    }
  }
  return impact;
}

export function hasProgressImpact(i: EditImpact): boolean {
  return (
    i.removedNodes.some((n) => n.status !== "belum_mulai") || i.removedOutcomes > 0 || i.resetOutcomes.length > 0 || i.nodesWithNewOutcomes.length > 0
  );
}

/** Bentuk minimal roadmap dari database yang bisa diedit (lihat RoadmapDetail di server/queries/roadmaps.ts). */
export type EditableSource = {
  title: string;
  goal: string;
  finalOutcomes: string[];
  mode: RoadmapFile["roadmap"]["mode"];
  phases: { title: string; description: string; nodes: { id: string }[] }[];
  nodesById: Record<
    string,
    {
      id: string;
      key: string;
      title: string;
      summary: string;
      practice: string;
      estimateMinutes: number | null;
      status: NodeStatus;
      prerequisiteIds: string[];
      outcomes: { id: string; statement: string; bloom: FileOutcome["bloom"]; passCriteria: string; status: OutcomeStatus }[];
    }
  >;
};

export function toEditableFile(r: EditableSource): EditableFile {
  return {
    version: 1,
    roadmap: {
      title: r.title,
      goal: r.goal,
      finalOutcomes: r.finalOutcomes,
      mode: r.mode,
      phases: r.phases.map((p) => ({
        title: p.title,
        description: p.description,
        nodes: p.nodes.map(({ id }) => {
          const n = r.nodesById[id];
          return {
            id: n.id,
            status: n.status,
            key: n.key,
            title: n.title,
            summary: n.summary,
            practice: n.practice,
            estimateMinutes: n.estimateMinutes,
            prerequisites: n.prerequisiteIds.map((pid) => r.nodesById[pid]?.key).filter((k): k is string => !!k),
            outcomes: n.outcomes.map((o) => ({
              id: o.id,
              status: o.status,
              statement: o.statement,
              bloom: o.bloom,
              passCriteria: o.passCriteria,
            })),
          };
        }),
      })),
    },
  };
}
