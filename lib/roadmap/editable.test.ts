import { describe, expect, it } from "vitest";

import { computeEditImpact, hasProgressImpact, type EditableFile } from "./editable";

function file(nodes: EditableFile["roadmap"]["phases"][number]["nodes"]): EditableFile {
  return { version: 1, roadmap: { title: "R", goal: "G", finalOutcomes: [], mode: "berurutan", phases: [{ title: "F", description: "", nodes }] } };
}
const o = (id: string | undefined, statement: string, status: "belum" | "lulus" = "belum") => ({
  id,
  statement,
  bloom: "menerapkan" as const,
  passCriteria: "K",
  status,
});
const node = (id: string | undefined, title: string, status: "belum_mulai" | "dikuasai", outcomes: ReturnType<typeof o>[]) => ({
  id,
  key: title.toLowerCase(),
  title,
  summary: "",
  practice: "",
  estimateMinutes: 60,
  prerequisites: [],
  status,
  outcomes,
});

describe("computeEditImpact", () => {
  const before = file([
    node("n1", "A", "dikuasai", [o("o1", "Menghitung", "lulus"), o("o2", "Menjelaskan", "lulus")]),
    node("n2", "B", "belum_mulai", [o("o3", "Mengonfigurasi"), o("o4", "Membedakan")]),
  ]);

  it("tanpa perubahan: tidak ada dampak", () => {
    expect(hasProgressImpact(computeEditImpact(before, before))).toBe(false);
  });

  it("judul/urutan berubah tanpa mengubah capaian: tidak ada dampak", () => {
    const after = file([before.roadmap.phases[0].nodes[1], { ...before.roadmap.phases[0].nodes[0], title: "A baru", key: "a-baru" }]);
    expect(hasProgressImpact(computeEditImpact(before, after))).toBe(false);
  });

  it("mendeteksi capaian lulus yang diubah, capaian dihapus, capaian baru di node dikuasai, node dihapus", () => {
    const after = file([
      node("n1", "A", "dikuasai", [o("o1", "Menghitung dua hal", "lulus"), o(undefined, "Merancang")]),
    ]);
    const i = computeEditImpact(before, after);
    expect(i.resetOutcomes).toEqual([{ node: "A", statement: "Menghitung dua hal" }]);
    expect(i.removedOutcomes).toBe(1);
    expect(i.nodesWithNewOutcomes).toEqual(["A"]);
    expect(i.removedNodes).toEqual([{ title: "B", status: "belum_mulai" }]);
    expect(hasProgressImpact(i)).toBe(true);
  });
});
