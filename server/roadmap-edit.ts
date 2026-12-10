import "server-only";

import { eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { outcomeContentChanged } from "@/lib/roadmap/editable";
import { parseRoadmapFile } from "@/lib/roadmap/format";
import { reviewFieldsForTransition } from "@/lib/roadmap/review-rules";
import { nodeStatusAfterEdit } from "@/lib/roadmap/test-rules";
import { db, schema } from "@/server/db";

const { roadmaps, phases, nodes, outcomes, nodePrerequisites, nodeStatusChanges } = schema;

/** Id dari database yang dibawa editor (diambil terpisah; format berkas roadmap tidak memuat id). */
const idsSchema = z.object({
  roadmap: z.object({
    phases: z.array(
      z.object({
        nodes: z.array(
          z.object({
            id: z.uuid().optional(),
            outcomes: z.array(z.object({ id: z.uuid().optional() })),
          }),
        ),
      }),
    ),
  }),
});

export type EditResult =
  | { ok: true; data: { reset: number; removedNodes: number; statusChanges: number } }
  | { ok: false; error: string; errors?: string[] };

/**
 * Terapkan editan ke roadmap yang sudah aktif (SPEC §11 Editor roadmap), dalam satu transaksi.
 * - Node & capaian dicocokkan lewat id, sehingga sesi, uji, catatan, dan status tetap melekat
 *   walau judul, key, urutan, atau fasenya berubah.
 * - Node/capaian yang dihapus ikut menghapus data turunannya (cascade).
 * - Capaian lulus yang isinya berubah kembali Belum; status node dihitung ulang dan dicatat.
 */
export async function applyRoadmapEdit(roadmapId: string, input: unknown): Promise<EditResult> {
  if (!z.uuid().safeParse(roadmapId).success) return { ok: false, error: "ID roadmap tidak valid." };
  const parsed = parseRoadmapFile(input);
  if (!parsed.ok) return { ok: false, error: "Roadmap belum valid. Perbaiki dulu daftar masalahnya.", errors: parsed.errors };
  const ids = idsSchema.safeParse(input);
  if (!ids.success) return { ok: false, error: "Data editor tidak valid." };
  const file = parsed.data.roadmap;

  return db.transaction(async (tx) => {
    const [roadmap] = await tx.select({ id: roadmaps.id }).from(roadmaps).where(eq(roadmaps.id, roadmapId)).for("update");
    if (!roadmap) return { ok: false, error: "Roadmap tidak ditemukan." } as const;

    const oldPhases = await tx.select().from(phases).where(eq(phases.roadmapId, roadmapId)).orderBy(phases.position);
    const oldNodes = await tx.select().from(nodes).where(eq(nodes.roadmapId, roadmapId));
    const oldNodeById = new Map(oldNodes.map((n) => [n.id, n]));
    const oldOutcomes = oldNodes.length
      ? await tx.select().from(outcomes).where(inArray(outcomes.nodeId, oldNodes.map((n) => n.id)))
      : [];
    const oldOutcomeById = new Map(oldOutcomes.map((o) => [o.id, o]));

    await tx
      .update(roadmaps)
      .set({ title: file.title, goal: file.goal, finalOutcomes: file.finalOutcomes, mode: file.mode, updatedAt: new Date() })
      .where(eq(roadmaps.id, roadmapId));

    // Fase: dicocokkan menurut urutan.
    const phaseIds: string[] = [];
    for (const [pi, p] of file.phases.entries()) {
      const old = oldPhases[pi];
      if (old) {
        await tx.update(phases).set({ title: p.title, description: p.description, position: pi }).where(eq(phases.id, old.id));
        phaseIds.push(old.id);
      } else {
        const [row] = await tx
          .insert(phases)
          .values({ roadmapId, title: p.title, description: p.description, position: pi })
          .returning({ id: phases.id });
        phaseIds.push(row.id);
      }
    }

    // Node yang dipertahankan: id dari editor yang memang milik roadmap ini (dan tidak dipakai dua kali).
    const keptIds = new Set<string>();
    const nodeIdAt = file.phases.map((p, pi) =>
      p.nodes.map((_, ni) => {
        const id = ids.data.roadmap.phases[pi]?.nodes[ni]?.id;
        if (id && oldNodeById.has(id) && !keptIds.has(id)) {
          keptIds.add(id);
          return id;
        }
        return null;
      }),
    );

    const removedNodes = oldNodes.filter((n) => !keptIds.has(n.id));
    if (removedNodes.length) await tx.delete(nodes).where(inArray(nodes.id, removedNodes.map((n) => n.id)));
    // Key unik per roadmap: pindahkan dulu ke key sementara supaya tukar-menukar key tidak bentrok.
    for (const id of keptIds) await tx.update(nodes).set({ key: `__tmp_${id}` }).where(eq(nodes.id, id));

    const idByKey = new Map<string, string>();
    const touched: string[] = [];
    let reset = 0;
    for (const [pi, p] of file.phases.entries()) {
      for (const [ni, n] of p.nodes.entries()) {
        const values = {
          phaseId: phaseIds[pi],
          key: n.key,
          title: n.title,
          summary: n.summary,
          practice: n.practice,
          estimateMinutes: n.estimateMinutes ?? null,
          position: ni,
          updatedAt: new Date(),
        };
        let nodeId = nodeIdAt[pi][ni];
        if (nodeId) await tx.update(nodes).set(values).where(eq(nodes.id, nodeId));
        else nodeId = (await tx.insert(nodes).values({ roadmapId, ...values }).returning({ id: nodes.id }))[0].id;
        idByKey.set(n.key, nodeId);

        // Capaian: dicocokkan lewat id milik node ini.
        const editorOutcomes = ids.data.roadmap.phases[pi]?.nodes[ni]?.outcomes ?? [];
        const keptOutcomes = new Set<string>();
        let changed = !nodeIdAt[pi][ni];
        for (const [oi, o] of n.outcomes.entries()) {
          const oid = editorOutcomes[oi]?.id;
          const old = oid ? oldOutcomeById.get(oid) : undefined;
          if (old && old.nodeId === nodeId && !keptOutcomes.has(old.id)) {
            keptOutcomes.add(old.id);
            const resetThis = old.status === "lulus" && outcomeContentChanged(old, o);
            if (resetThis) {
              reset++;
              changed = true;
            }
            await tx
              .update(outcomes)
              .set({
                statement: o.statement,
                bloom: o.bloom,
                passCriteria: o.passCriteria,
                position: oi,
                ...(resetThis ? { status: "belum" as const } : {}),
              })
              .where(eq(outcomes.id, old.id));
          } else {
            changed = true;
            await tx.insert(outcomes).values({ nodeId, statement: o.statement, bloom: o.bloom, passCriteria: o.passCriteria, position: oi });
          }
        }
        const dropped = oldOutcomes.filter((o) => o.nodeId === nodeId && !keptOutcomes.has(o.id));
        if (dropped.length) {
          changed = true;
          await tx.delete(outcomes).where(inArray(outcomes.id, dropped.map((o) => o.id)));
        }
        if (changed && nodeIdAt[pi][ni]) touched.push(nodeId);
      }
    }

    const extraPhases = oldPhases.slice(file.phases.length);
    if (extraPhases.length) await tx.delete(phases).where(inArray(phases.id, extraPhases.map((p) => p.id)));

    const allNodeIds = [...idByKey.values()];
    await tx.delete(nodePrerequisites).where(inArray(nodePrerequisites.nodeId, allNodeIds));
    const prereqs = file.phases.flatMap((p) =>
      p.nodes.flatMap((n) => n.prerequisites.map((k) => ({ nodeId: idByKey.get(n.key)!, prerequisiteId: idByKey.get(k)! }))),
    );
    if (prereqs.length) await tx.insert(nodePrerequisites).values(prereqs);

    // Status node yang capaiannya berubah dihitung ulang (hasil terbaru yang berlaku).
    let statusChanges = 0;
    for (const nodeId of touched) {
      const old = oldNodeById.get(nodeId)!;
      const current = old.status;
      const now = await tx.select({ status: outcomes.status }).from(outcomes).where(eq(outcomes.nodeId, nodeId));
      const next = nodeStatusAfterEdit(current, now);
      if (next === current) continue;
      statusChanges++;
      await tx
        .update(nodes)
        .set({ status: next, statusSource: "otomatis", ...reviewFieldsForTransition(current, next, old.reviewIntervalDays, new Date()) })
        .where(eq(nodes.id, nodeId));
      await tx.insert(nodeStatusChanges).values({
        nodeId,
        fromStatus: current,
        toStatus: next,
        source: "otomatis",
        reason: "Capaian node diubah lewat editor roadmap",
      });
    }

    return { ok: true, data: { reset, removedNodes: removedNodes.length, statusChanges } } as const;
  });
}
