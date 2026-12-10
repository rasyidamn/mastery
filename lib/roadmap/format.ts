import { z } from "zod";

import {
  BLOOM_LEVELS,
  MAX_OUTCOMES,
  MIN_OUTCOMES,
  ROADMAP_MODES,
  VAGUE_VERBS,
  type BloomLevel,
  type RoadmapMode,
} from "./constants";
import { findCycle } from "./graph";

/**
 * Format berkas impor/ekspor roadmap (JSON).
 * Hanya berisi definisi roadmap (fase, node, prasyarat, capaian), bukan progres belajar.
 * Prasyarat merujuk `key` node lain di berkas yang sama.
 */
export const ROADMAP_FILE_VERSION = 1;

const text = (label: string) =>
  z.string({ error: `${label} wajib diisi` }).trim().min(1, { error: `${label} wajib diisi` });

/** Kata pertama pernyataan capaian tidak boleh kata kerja yang tidak terukur (SPEC §2). */
const statementSchema = text("Pernyataan capaian").superRefine((statement, ctx) => {
  const first = statement.split(/\s+/)[0] ?? "";
  if ((VAGUE_VERBS as readonly string[]).includes(first.toLowerCase())) {
    ctx.addIssue({
      code: "custom",
      message: `"${first}" tidak terukur; pakai kata kerja seperti menghitung, menjelaskan, mengonfigurasi, mendiagnosis`,
    });
  }
});

const outcomeSchema = z.object({
  statement: statementSchema,
  bloom: z.enum(BLOOM_LEVELS, { error: `Level Bloom harus salah satu dari: ${BLOOM_LEVELS.join(", ")}` }),
  passCriteria: text("Kriteria lulus"),
});

const nodeSchema = z.object({
  key: z
    .string({ error: "key wajib diisi" })
    .regex(/^[a-z0-9][a-z0-9_-]*$/, { error: "key hanya boleh huruf kecil, angka, - dan _ (mis. subnetting-cidr)" }),
  title: text("Judul node"),
  summary: z.string().trim().default(""),
  practice: z.string().trim().default(""),
  estimateMinutes: z.number().int().positive({ error: "Perkiraan waktu harus lebih dari 0 menit" }).nullish(),
  prerequisites: z.array(z.string()).default([]),
  outcomes: z
    .array(outcomeSchema)
    .min(MIN_OUTCOMES, { error: `Setiap node butuh ${MIN_OUTCOMES}–${MAX_OUTCOMES} capaian` })
    .max(MAX_OUTCOMES, { error: `Setiap node butuh ${MIN_OUTCOMES}–${MAX_OUTCOMES} capaian; pecah node ini bila terlalu besar` }),
});

const phaseSchema = z.object({
  title: text("Judul fase"),
  description: z.string().trim().default(""),
  nodes: z.array(nodeSchema).min(1, { error: "Fase butuh minimal 1 node" }),
});

export const roadmapFileSchema = z
  .object({
    version: z.literal(ROADMAP_FILE_VERSION, { error: `version harus ${ROADMAP_FILE_VERSION}` }),
    roadmap: z.object({
      title: text("Judul roadmap"),
      goal: text("Tujuan akhir"),
      finalOutcomes: z.array(z.string().trim().min(1)).default([]),
      mode: z.enum(ROADMAP_MODES).default("berurutan"),
      phases: z.array(phaseSchema).min(1, { error: "Roadmap butuh minimal 1 fase" }),
    }),
  })
  .superRefine((file, ctx) => {
    const phases = file.roadmap.phases;
    const seen = new Set<string>();

    phases.forEach((phase, pi) =>
      phase.nodes.forEach((node, ni) => {
        const path = ["roadmap", "phases", pi, "nodes", ni];
        if (seen.has(node.key)) {
          ctx.addIssue({ code: "custom", path: [...path, "key"], message: `key "${node.key}" sudah dipakai node lain` });
        }
        seen.add(node.key);
      }),
    );

    phases.forEach((phase, pi) =>
      phase.nodes.forEach((node, ni) =>
        node.prerequisites.forEach((p, ri) => {
          const path = ["roadmap", "phases", pi, "nodes", ni, "prerequisites", ri];
          if (p === node.key) ctx.addIssue({ code: "custom", path, message: "Node tidak boleh menjadi prasyarat dirinya sendiri" });
          else if (!seen.has(p)) ctx.addIssue({ code: "custom", path, message: `Prasyarat "${p}" tidak ada di roadmap ini` });
        }),
      ),
    );

    const allNodes = phases.flatMap((p) => p.nodes);
    const cycle = findCycle(
      allNodes.map((n) => n.key),
      allNodes.flatMap((n) => n.prerequisites.filter((p) => seen.has(p) && p !== n.key).map((p) => ({ nodeId: n.key, prerequisiteId: p }))),
    );
    if (cycle) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: `Prasyarat berputar: ${cycle.join(" → ")}`,
      });
    }
  });

export type RoadmapFile = z.infer<typeof roadmapFileSchema>;
export type RoadmapFileInput = z.input<typeof roadmapFileSchema>;

const FIELD_LABELS: Record<string, string> = {
  version: "version",
  phases: "fase",
  nodes: "node",
  title: "judul",
  goal: "tujuan akhir",
  finalOutcomes: "capaian akhir",
  mode: "mode",
  description: "deskripsi",
  key: "key",
  summary: "ringkasan",
  practice: "latihan",
  estimateMinutes: "perkiraan waktu",
  prerequisites: "prasyarat",
  outcomes: "capaian",
  statement: "pernyataan",
  bloom: "level Bloom",
  passCriteria: "kriteria lulus",
};

/** Ubah path Zod menjadi lokasi yang mudah dibaca, mis. "Fase 1 › Node 2 (subnetting) › Capaian 1 › pernyataan". */
function describePath(path: readonly PropertyKey[], input: unknown): string {
  const parts: string[] = [];
  let cursor: unknown = input;
  path.forEach((seg, i) => {
    cursor = cursor && typeof cursor === "object" ? (cursor as Record<PropertyKey, unknown>)[seg] : undefined;
    if (typeof seg === "number") {
      const container = path[i - 1];
      if (container === "phases") parts.push(`Fase ${seg + 1}`);
      else if (container === "nodes") {
        const key = cursor && typeof cursor === "object" ? (cursor as { key?: unknown }).key : undefined;
        parts.push(`Node ${seg + 1}${typeof key === "string" ? ` (${key})` : ""}`);
      } else if (container === "outcomes") parts.push(`Capaian ${seg + 1}`);
      else if (container === "prerequisites") parts.push(`prasyarat ${seg + 1}`);
      else parts.push(`${FIELD_LABELS[String(container)] ?? String(container)} ${seg + 1}`);
      return;
    }
    // Nama array diwakili oleh indeks sesudahnya (mis. "Fase 1"), jadi tidak ditulis.
    if (seg === "roadmap" || typeof path[i + 1] === "number") return;
    parts.push(FIELD_LABELS[String(seg)] ?? String(seg));
  });
  return parts.join(" › ");
}

export type ParseResult = { ok: true; data: RoadmapFile } | { ok: false; errors: string[] };

/** Validasi isi berkas roadmap (sudah berupa objek). Pesan error dalam Bahasa Indonesia. */
export function parseRoadmapFile(input: unknown): ParseResult {
  const res = roadmapFileSchema.safeParse(input, { error: z.locales.id().localeError });
  if (res.success) return { ok: true, data: res.data };
  const errors = res.error.issues.map((issue) => {
    const where = describePath(issue.path, input);
    return where ? `${where}: ${issue.message}` : issue.message;
  });
  return { ok: false, errors: [...new Set(errors)] };
}

/** Validasi teks JSON (mis. hasil tempel atau unggah berkas). */
export function parseRoadmapJson(json: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (err) {
    return { ok: false, errors: [`Bukan JSON yang valid: ${err instanceof Error ? err.message : String(err)}`] };
  }
  return parseRoadmapFile(data);
}

/** Bentuk data roadmap lengkap yang dibutuhkan untuk ekspor. */
export type ExportableRoadmap = {
  title: string;
  goal: string;
  finalOutcomes: string[];
  mode: RoadmapMode;
  phases: {
    title: string;
    description: string;
    nodes: {
      id: string;
      key: string;
      title: string;
      summary: string;
      practice: string;
      estimateMinutes: number | null;
      prerequisiteIds: string[];
      outcomes: { statement: string; bloom: BloomLevel; passCriteria: string }[];
    }[];
  }[];
};

/** Susun berkas ekspor dari data database (prasyarat diubah dari id menjadi key). */
export function toRoadmapFile(r: ExportableRoadmap): RoadmapFile {
  const keyById = new Map(r.phases.flatMap((p) => p.nodes.map((n) => [n.id, n.key] as const)));
  return {
    version: ROADMAP_FILE_VERSION,
    roadmap: {
      title: r.title,
      goal: r.goal,
      finalOutcomes: r.finalOutcomes,
      mode: r.mode,
      phases: r.phases.map((p) => ({
        title: p.title,
        description: p.description,
        nodes: p.nodes.map((n) => ({
          key: n.key,
          title: n.title,
          summary: n.summary,
          practice: n.practice,
          estimateMinutes: n.estimateMinutes,
          prerequisites: n.prerequisiteIds.map((id) => keyById.get(id)).filter((k): k is string => !!k),
          outcomes: n.outcomes.map((o) => ({ statement: o.statement, bloom: o.bloom, passCriteria: o.passCriteria })),
        })),
      })),
    },
  };
}
