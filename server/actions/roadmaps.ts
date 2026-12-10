"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { NODE_STATUSES, ROADMAP_MODES } from "@/lib/roadmap/constants";
import { parseRoadmapJson, toRoadmapFile } from "@/lib/roadmap/format";
import { db, schema } from "@/server/db";
import { getRoadmap } from "@/server/queries/roadmaps";
import { applyRoadmapEdit } from "@/server/roadmap-edit";
import { changeNodeStatusManual, insertRoadmapFile } from "@/server/roadmap-store";

// Aplikasi dipakai satu orang lewat Tailscale (SPEC §12), jadi tidak ada cek login di sini.

const MAX_IMPORT_CHARS = 2_000_000;

function revalidateAll() {
  revalidatePath("/", "layout");
}

export type ImportPreview = { title: string; phases: number; nodes: number; outcomes: number };

/** Hasil validasi/impor: bila gagal, `errors` berisi daftar masalah per lokasi di berkas. */
export type ImportResult<T> = { ok: true; data: T } | { ok: false; error: string; errors: string[] };

function validate(json: string) {
  if (json.length > MAX_IMPORT_CHARS) return { ok: false as const, errors: ["Berkas terlalu besar (maks. 2 MB)."] };
  return parseRoadmapJson(json);
}

/** Validasi berkas roadmap tanpa menyimpan (untuk pratinjau). */
export async function previewRoadmapImport(json: string): Promise<ImportResult<ImportPreview>> {
  const res = validate(json);
  if (!res.ok) return { ok: false, error: "Berkas roadmap belum valid.", errors: res.errors };
  const r = res.data.roadmap;
  const allNodes = r.phases.flatMap((p) => p.nodes);
  return {
    ok: true,
    data: {
      title: r.title,
      phases: r.phases.length,
      nodes: allNodes.length,
      outcomes: allNodes.reduce((sum, n) => sum + n.outcomes.length, 0),
    },
  };
}

export async function importRoadmap(json: string): Promise<ImportResult<{ roadmapId: string }>> {
  const res = validate(json);
  if (!res.ok) return { ok: false, error: "Berkas roadmap belum valid.", errors: res.errors };
  const roadmapId = await insertRoadmapFile(db, res.data);
  revalidateAll();
  return { ok: true, data: { roadmapId } };
}

/** Berkas JSON roadmap (definisi saja, tanpa progres) untuk diunduh. */
export async function exportRoadmap(roadmapId: string): Promise<ActionResult<{ filename: string; json: string }>> {
  const roadmap = await getRoadmap(roadmapId);
  if (!roadmap) return fail("Roadmap tidak ditemukan.");
  const slug = roadmap.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "roadmap";
  return ok({ filename: `${slug}.json`, json: `${JSON.stringify(toRoadmapFile(roadmap), null, 2)}\n` });
}

const modeSchema = z.enum(ROADMAP_MODES);

export async function setRoadmapMode(roadmapId: string, mode: string): Promise<ActionResult> {
  const parsed = modeSchema.safeParse(mode);
  if (!parsed.success || !z.uuid().safeParse(roadmapId).success) return fail("Permintaan tidak valid.");
  const updated = await db
    .update(schema.roadmaps)
    .set({ mode: parsed.data })
    .where(eq(schema.roadmaps.id, roadmapId))
    .returning({ id: schema.roadmaps.id });
  if (!updated.length) return fail("Roadmap tidak ditemukan.");
  revalidateAll();
  return ok(undefined);
}

const manualStatusSchema = z.object({
  nodeId: z.uuid(),
  status: z.enum(NODE_STATUSES),
  reason: z.string().trim().min(1, { error: "Tulis alasan perubahan status." }).max(1000, { error: "Alasan terlalu panjang (maks. 1000 karakter)." }),
});

export async function setNodeStatusManual(input: { nodeId: string; status: string; reason: string }): Promise<ActionResult> {
  const parsed = manualStatusSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue.path[0] === "reason" ? fail(issue.message, { reason: issue.message }) : fail("Permintaan tidak valid.");
  }
  const res = await changeNodeStatusManual(db, parsed.data.nodeId, parsed.data.status, parsed.data.reason);
  if (!res.ok) return fail(res.error);
  revalidateAll();
  return ok(undefined);
}

/** Simpan editan roadmap aktif. Aturan & dampak progres ada di server/roadmap-edit.ts. */
export async function saveRoadmapEditAction(
  roadmapId: string,
  file: unknown,
): Promise<
  | { ok: true; data: { reset: number; removedNodes: number; statusChanges: number } }
  | { ok: false; error: string; errors?: string[] }
> {
  const r = await applyRoadmapEdit(roadmapId, file);
  if (r.ok) revalidateAll();
  return r;
}
