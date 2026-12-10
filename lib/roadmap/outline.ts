import { z } from "zod";

import { BLOOM_LEVELS, MAX_OUTCOMES, MIN_OUTCOMES, VAGUE_VERBS } from "./constants";
import type { RoadmapFile } from "./format";
import { findCycle } from "./graph";

/**
 * Kerangka roadmap dari AI perancang (SPEC §4 langkah 2) dan perincian per fase (langkah 3).
 * Skema sengaja sederhana (cocok untuk structured output); aturan dicek aplikasi di sini.
 */

export const outlineSchema = z.object({
  title: z.string(),
  goal: z.string(),
  finalOutcomes: z.array(z.string()),
  phases: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      nodes: z.array(
        z.object({
          key: z.string(),
          title: z.string(),
          summary: z.string(),
          prerequisites: z.array(z.string()),
          estimateMinutes: z.number().int(),
        }),
      ),
    }),
  ),
});
export type Outline = z.infer<typeof outlineSchema>;

export const phaseDetailSchema = z.object({
  nodes: z.array(
    z.object({
      key: z.string(),
      practice: z.string(),
      estimateMinutes: z.number().int(),
      outcomes: z.array(z.object({ statement: z.string(), bloom: z.enum(BLOOM_LEVELS), passCriteria: z.string() })),
    }),
  ),
});
export type PhaseDetail = z.infer<typeof phaseDetailSchema>;

/** "Subnetting & CIDR" → "subnetting-cidr". */
export function slugify(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "node"
  );
}

/** Key unik berdasarkan judul (dipakai editor saat menambah node). */
export function uniqueKey(base: string, taken: Set<string>): string {
  const slug = slugify(base);
  let key = slug;
  for (let i = 2; taken.has(key); i++) key = `${slug}-${i}`;
  return key;
}

/**
 * Rapikan kerangka dari AI: trim, key dijadikan slug unik, prasyarat dipetakan ke key baru,
 * prasyarat ke diri sendiri / tak dikenal / ganda dibuang, perkiraan waktu minimal 15 menit.
 */
export function normalizeOutline(o: Outline): Outline {
  const taken = new Set<string>();
  const keyMap = new Map<string, string>();
  const phases = o.phases.map((p) => ({
    // "Fase 1: Dasar" → "Dasar" (nomor fase sudah ditampilkan aplikasi).
    title: p.title.trim().replace(/^fase\s*\d+\s*[:.\-–—]\s*/i, ""),
    description: p.description.trim(),
    nodes: p.nodes.map((n) => {
      const key = uniqueKey(n.key.trim() || n.title, taken);
      taken.add(key);
      if (!keyMap.has(n.key)) keyMap.set(n.key, key);
      return { ...n, key, title: n.title.trim(), summary: n.summary.trim(), estimateMinutes: Math.max(15, n.estimateMinutes || 0) };
    }),
  }));
  for (const p of phases) {
    for (const n of p.nodes) {
      const mapped = n.prerequisites.map((k) => keyMap.get(k) ?? keyMap.get(k.trim()) ?? "").filter((k) => k && k !== n.key);
      n.prerequisites = [...new Set(mapped)];
    }
  }
  return {
    title: o.title.trim(),
    goal: o.goal.trim(),
    finalOutcomes: o.finalOutcomes.map((s) => s.trim()).filter(Boolean),
    phases: phases.filter((p) => p.nodes.length),
  };
}

/** Masalah kerangka yang harus diperbaiki sebelum dirinci (Bahasa Indonesia). Kosong = valid. */
export function outlineProblems(o: Outline): string[] {
  const problems: string[] = [];
  if (!o.title) problems.push("Judul roadmap kosong.");
  if (!o.goal) problems.push("Tujuan akhir kosong.");
  if (!o.phases.length) problems.push("Kerangka belum punya fase.");
  o.phases.forEach((p, i) => {
    if (!p.title) problems.push(`Fase ${i + 1} belum punya judul.`);
    p.nodes.forEach((n) => {
      if (!n.title) problems.push(`Node "${n.key}" belum punya judul.`);
    });
  });
  const nodes = o.phases.flatMap((p) => p.nodes);
  const cycle = findCycle(
    nodes.map((n) => n.key),
    nodes.flatMap((n) => n.prerequisites.map((p) => ({ nodeId: n.key, prerequisiteId: p }))),
  );
  if (cycle) problems.push(`Prasyarat berputar: ${cycle.join(" → ")}`);
  return problems;
}

/** Masalah capaian satu node hasil perincian (dipakai untuk meminta AI memperbaiki fase itu). */
export function nodeDetailProblems(node: PhaseDetail["nodes"][number]): string[] {
  const problems: string[] = [];
  if (node.outcomes.length < MIN_OUTCOMES || node.outcomes.length > MAX_OUTCOMES) {
    problems.push(`butuh ${MIN_OUTCOMES}–${MAX_OUTCOMES} capaian (sekarang ${node.outcomes.length})`);
  }
  node.outcomes.forEach((o, i) => {
    const first = o.statement.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    if (!o.statement.trim()) problems.push(`capaian ${i + 1} kosong`);
    else if ((VAGUE_VERBS as readonly string[]).includes(first)) problems.push(`capaian ${i + 1} diawali "${first}" yang tidak terukur`);
    if (!o.passCriteria.trim()) problems.push(`capaian ${i + 1} belum punya kriteria lulus`);
  });
  return problems;
}

/** Gabungkan kerangka dan perincian per fase menjadi format berkas roadmap (untuk ditinjau). */
export function assembleRoadmapFile(outline: Outline, details: PhaseDetail[]): RoadmapFile {
  return {
    version: 1,
    roadmap: {
      title: outline.title,
      goal: outline.goal,
      finalOutcomes: outline.finalOutcomes,
      mode: "berurutan",
      phases: outline.phases.map((p, pi) => {
        const byKey = new Map((details[pi]?.nodes ?? []).map((n) => [n.key.trim(), n]));
        return {
          title: p.title,
          description: p.description,
          nodes: p.nodes.map((n) => {
            const d = byKey.get(n.key);
            return {
              key: n.key,
              title: n.title,
              summary: n.summary,
              practice: d?.practice.trim() ?? "",
              estimateMinutes: Math.max(15, d?.estimateMinutes || n.estimateMinutes || 60),
              prerequisites: n.prerequisites,
              outcomes: (d?.outcomes ?? []).map((o) => ({
                statement: o.statement.trim(),
                bloom: o.bloom,
                passCriteria: o.passCriteria.trim(),
              })),
            };
          }),
        };
      }),
    },
  };
}
