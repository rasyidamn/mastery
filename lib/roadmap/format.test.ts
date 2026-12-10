import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { parseRoadmapFile, parseRoadmapJson, toRoadmapFile, type RoadmapFile } from "./format";

const examplePath = path.join(__dirname, "../../data/contoh/jaringan-dasar.json");
const example = () => JSON.parse(readFileSync(examplePath, "utf8"));

const outcome = (statement = "Menghitung jumlah host") => ({
  statement,
  bloom: "menerapkan",
  passCriteria: "Hasil benar",
});

function file(nodes: Record<string, unknown>[]) {
  return { version: 1, roadmap: { title: "T", goal: "G", phases: [{ title: "F", nodes }] } };
}

function node(key: string, extra: Record<string, unknown> = {}) {
  return { key, title: key.toUpperCase(), outcomes: [outcome(), outcome("Menjelaskan alasan")], ...extra };
}

function errorsOf(input: unknown): string[] {
  const res = parseRoadmapFile(input);
  if (res.ok) throw new Error("seharusnya tidak valid");
  return res.errors;
}

describe("parseRoadmapFile", () => {
  it("menerima roadmap contoh", () => {
    const res = parseRoadmapFile(example());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.roadmap.phases).toHaveLength(3);
      expect(res.data.roadmap.phases.flatMap((p) => p.nodes)).toHaveLength(9);
    }
  });

  it("mengisi nilai bawaan", () => {
    const res = parseRoadmapFile(file([node("a")]));
    expect(res.ok && res.data.roadmap.mode).toBe("berurutan");
    expect(res.ok && res.data.roadmap.phases[0].nodes[0].prerequisites).toEqual([]);
  });

  it("menolak capaian kurang dari 2 atau lebih dari 5", () => {
    const few = errorsOf(file([node("a", { outcomes: [outcome()] })]));
    expect(few.join("\n")).toMatch(/Fase 1 › Node 1 \(a\) › capaian: Setiap node butuh 2–5 capaian/);
    const many = errorsOf(file([node("a", { outcomes: Array.from({ length: 6 }, () => outcome()) })]));
    expect(many.join("\n")).toMatch(/pecah node ini/);
  });

  it("menolak level Bloom yang tidak dikenal", () => {
    const errs = errorsOf(file([node("a", { outcomes: [outcome(), { ...outcome(), bloom: "hafalan" }] })]));
    expect(errs.join("\n")).toMatch(/Capaian 2 › level Bloom: Level Bloom harus salah satu dari/);
  });

  it("menolak kata kerja tidak terukur", () => {
    const errs = errorsOf(file([node("a", { outcomes: [outcome("Memahami subnetting"), outcome("mengetahui DNS")] })]));
    expect(errs).toHaveLength(2);
    expect(errs[0]).toMatch(/Capaian 1 › pernyataan: "Memahami" tidak terukur/);
  });

  it("menolak key ganda, prasyarat tak dikenal, dan prasyarat diri sendiri", () => {
    const errs = errorsOf(file([node("a"), node("a"), node("b", { prerequisites: ["zzz", "b"] })])).join("\n");
    expect(errs).toMatch(/key "a" sudah dipakai/);
    expect(errs).toMatch(/Prasyarat "zzz" tidak ada/);
    expect(errs).toMatch(/prasyarat dirinya sendiri/);
  });

  it("menolak prasyarat berputar", () => {
    const errs = errorsOf(file([node("a", { prerequisites: ["b"] }), node("b", { prerequisites: ["a"] })]));
    expect(errs.join("\n")).toMatch(/Prasyarat berputar: (a → b → a|b → a → b)/);
  });

  it("menolak version yang salah dan field wajib kosong, dengan pesan Bahasa Indonesia", () => {
    const errs = errorsOf({ version: 2, roadmap: { title: "", goal: "G", phases: [] } }).join("\n");
    expect(errs).toMatch(/version: version harus 1/);
    expect(errs).toMatch(/judul: Judul roadmap wajib diisi/);
    expect(errs).toMatch(/Roadmap butuh minimal 1 fase/);
  });

  it("melaporkan JSON yang rusak", () => {
    const res = parseRoadmapJson("{ bukan json");
    expect(res.ok).toBe(false);
    expect(!res.ok && res.errors[0]).toMatch(/Bukan JSON yang valid/);
  });
});

describe("toRoadmapFile", () => {
  it("ekspor lalu impor ulang menghasilkan data yang sama", () => {
    const parsed = parseRoadmapFile(example());
    if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
    const original: RoadmapFile = parsed.data;

    // Simulasikan data dari database: prasyarat berupa id, bukan key.
    const idOf = (key: string) => `id-${key}`;
    const exported = toRoadmapFile({
      ...original.roadmap,
      phases: original.roadmap.phases.map((p) => ({
        ...p,
        nodes: p.nodes.map((n) => ({
          ...n,
          id: idOf(n.key),
          estimateMinutes: n.estimateMinutes ?? null,
          prerequisiteIds: n.prerequisites.map(idOf),
        })),
      })),
    });

    const reparsed = parseRoadmapFile(JSON.parse(JSON.stringify(exported)));
    expect(reparsed).toEqual({ ok: true, data: original });
  });
});

describe("parseRoadmapFile: beberapa masalah sekaligus", () => {
  it("melaporkan kata kerja tidak terukur bersama error field lain", () => {
    const errs = errorsOf(
      file([node("a", { outcomes: [outcome("Memahami A"), { ...outcome(), bloom: "hafal" }] })]),
    ).join("\n");
    expect(errs).toMatch(/"Memahami" tidak terukur/);
    expect(errs).toMatch(/level Bloom/);
  });
});
