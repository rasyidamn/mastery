import { describe, expect, it } from "vitest";

import type { NodeView, RoadmapDetail } from "../../server/queries/roadmaps";
import { tutorContextBlock } from "./prompts";

function fixture(unmet: boolean) {
  const prereq = { id: "p", title: "Biner & IP", status: "belum_mulai", prerequisiteIds: [] } as unknown as NodeView;
  const node = {
    id: "n",
    phaseId: "f1",
    title: "Subnetting",
    summary: "Membagi jaringan",
    practice: "Hitung 5 soal",
    status: "sedang_dipelajari",
    prerequisiteIds: ["p"],
    outcomes: [
      { id: "o1", statement: "Menghitung subnet", bloom: "menerapkan", passCriteria: "Hasil benar", status: "belum" },
      { id: "o2", statement: "Menjelaskan CIDR", bloom: "memahami", passCriteria: "Menyebut prefix", status: "lulus" },
    ],
    access: { locked: false, unmetPrereqs: unmet ? ["p"] : [], reviewPrereqs: [] },
  } as unknown as NodeView;
  const roadmap = {
    title: "Jaringan",
    goal: "Jadi IT support",
    mode: "bebas",
    phases: [{ id: "f1", title: "Dasar" }],
    nodesById: { p: prereq, n: node },
  } as unknown as RoadmapDetail;
  return { roadmap, node };
}

describe("tutorContextBlock", () => {
  it("memuat capaian dengan status resmi, Bloom, dan kriteria", () => {
    const { roadmap, node } = fixture(false);
    const text = tutorContextBlock(roadmap, node, 1);
    expect(text).toContain('<capaian nomor="1" status="Belum">');
    expect(text).toContain('<capaian nomor="2" status="Lulus">');
    expect(text).toContain("Level Bloom: Menerapkan");
    expect(text).toContain("Kriteria lulus: Hasil benar");
    expect(text).toContain("tidak perlu cek prasyarat");
    expect(text).toContain("sesi pertama");
  });

  it("meminta cek prasyarat bila ada yang belum dikuasai", () => {
    const { roadmap, node } = fixture(true);
    const text = tutorContextBlock(roadmap, node, 3);
    expect(text).toMatch(/BELUM dikuasai.*Biner & IP/);
    expect(text).toContain("sesi ke-3");
    expect(text).not.toMatch(/\n\n\n/);
  });

  it("menyertakan catatan, kesalahan aktif, dan catatan prasyarat", () => {
    const { roadmap, node } = fixture(false);
    const text = tutorContextBlock(roadmap, node, 2, {
      notes: "### Capaian 1\n- 192 = 11000000",
      activeMistakes: [{ number: 1, description: "Mengira /24 berarti 24 host", correction: "/24 = 24 bit network" }],
      prerequisiteNotes: [{ title: "Biner & IP", notes: "- 8 bit per oktet" }],
    });
    expect(text).toContain("<catatan_node>\n### Capaian 1");
    expect(text).toContain("[capaian 1] Mengira /24 berarti 24 host → yang benar: /24 = 24 bit network");
    expect(text).toContain("## Biner & IP\n- 8 bit per oktet");
    expect(text).toContain("Lanjutkan dari <catatan_node>");
  });

  it("tanpa ingatan: catatan kosong, tanpa blok prasyarat", () => {
    const { roadmap, node } = fixture(false);
    const text = tutorContextBlock(roadmap, node, 1);
    expect(text).toContain("(belum ada catatan)");
    expect(text).not.toContain("<catatan_prasyarat>");
  });
});
