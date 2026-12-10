import { describe, expect, it } from "vitest";

import { parseRoadmapFile } from "./format";
import { assembleRoadmapFile, nodeDetailProblems, normalizeOutline, outlineProblems, slugify, uniqueKey, type Outline } from "./outline";

const outline: Outline = {
  title: " Jaringan ",
  goal: "Bisa mengelola jaringan kantor kecil",
  finalOutcomes: ["Merancang jaringan kantor", " "],
  phases: [
    {
      title: "Fase 1: Dasar",
      description: "",
      nodes: [
        { key: "Biner IP", title: "Biner & IP", summary: "", prerequisites: [], estimateMinutes: 90 },
        { key: "subnet", title: "Subnetting", summary: "", prerequisites: ["Biner IP", "subnet", "hantu"], estimateMinutes: 0 },
      ],
    },
    { title: "Kosong", description: "", nodes: [] },
  ],
};

describe("slugify / uniqueKey", () => {
  it("membuat key yang valid dan unik", () => {
    expect(slugify("Subnetting & CIDR (dasar)")).toBe("subnetting-cidr-dasar");
    expect(slugify("Ãéí")).toBe("aei");
    expect(uniqueKey("DNS", new Set(["dns", "dns-2"]))).toBe("dns-3");
  });
});

describe("normalizeOutline", () => {
  it("merapikan key, prasyarat, waktu, dan fase kosong", () => {
    const n = normalizeOutline(outline);
    expect(n.title).toBe("Jaringan");
    expect(n.finalOutcomes).toEqual(["Merancang jaringan kantor"]);
    expect(n.phases).toHaveLength(1);
    expect(n.phases[0].title).toBe("Dasar");
    expect(n.phases[0].nodes.map((x) => x.key)).toEqual(["biner-ip", "subnet"]);
    expect(n.phases[0].nodes[1].prerequisites).toEqual(["biner-ip"]);
    expect(n.phases[0].nodes[1].estimateMinutes).toBe(15);
    expect(outlineProblems(n)).toEqual([]);
  });

  it("mendeteksi prasyarat berputar", () => {
    const n = normalizeOutline({
      ...outline,
      phases: [
        {
          title: "F",
          description: "",
          nodes: [
            { key: "a", title: "A", summary: "", prerequisites: ["b"], estimateMinutes: 60 },
            { key: "b", title: "B", summary: "", prerequisites: ["a"], estimateMinutes: 60 },
          ],
        },
      ],
    });
    expect(outlineProblems(n).join()).toMatch(/Prasyarat berputar/);
  });
});

describe("nodeDetailProblems", () => {
  it("menolak capaian terlalu sedikit dan kata kerja kabur", () => {
    const p = nodeDetailProblems({
      key: "x",
      practice: "",
      estimateMinutes: 60,
      outcomes: [{ statement: "Memahami subnet", bloom: "memahami", passCriteria: "" }],
    });
    expect(p.join("; ")).toMatch(/butuh 2–5 capaian/);
    expect(p.join("; ")).toMatch(/"memahami" yang tidak terukur/);
    expect(p.join("; ")).toMatch(/belum punya kriteria lulus/);
  });
});

describe("assembleRoadmapFile", () => {
  it("hasil gabungan lolos validasi format impor", () => {
    const n = normalizeOutline(outline);
    const outcomes = [
      { statement: "Mengonversi oktet ke biner", bloom: "menerapkan" as const, passCriteria: "Hasil benar" },
      { statement: "Menjelaskan struktur IPv4", bloom: "memahami" as const, passCriteria: "Menyebut 4 oktet" },
    ];
    const file = assembleRoadmapFile(n, [
      {
        nodes: [
          { key: "biner-ip", practice: "Latihan konversi", estimateMinutes: 120, outcomes },
          { key: "subnet", practice: "Soal subnet", estimateMinutes: 90, outcomes },
        ],
      },
    ]);
    const parsed = parseRoadmapFile(file);
    expect(parsed.ok).toBe(true);
    expect(file.roadmap.phases[0].nodes[0].estimateMinutes).toBe(120);
  });
});
