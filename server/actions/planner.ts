"use server";

import { revalidatePath } from "next/cache";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { activateDraft, generateDetails, generateOutline, saveDraftFile } from "@/server/planner-service";

/* Tanpa auth: aplikasi satu pengguna lewat Tailscale/LAN (lihat README). Aturan ada di server/planner-service.ts. */

export type PlannerActionResult<T = undefined> = ActionResult<T> | { ok: false; error: string; errors?: string[] };

const refresh = () => revalidatePath("/", "layout");

export async function generateOutlineAction(sessionId: string): Promise<PlannerActionResult<{ phases: number; nodes: number }>> {
  const r = await generateOutline(sessionId);
  if (!r.ok) return { ok: false, error: r.error, errors: r.errors };
  refresh();
  return ok({ phases: r.data.outline.phases.length, nodes: r.data.outline.phases.reduce((n, p) => n + p.nodes.length, 0) });
}

export async function generateDetailsAction(sessionId: string): Promise<PlannerActionResult<{ problems: number }>> {
  const r = await generateDetails(sessionId);
  if (!r.ok) return fail(r.error);
  refresh();
  return ok(r.data);
}

export async function saveDraftAction(sessionId: string, file: unknown): Promise<PlannerActionResult> {
  const r = await saveDraftFile(sessionId, file);
  return r.ok ? ok(undefined) : fail(r.error);
}

export async function activateDraftAction(sessionId: string, file: unknown): Promise<PlannerActionResult<{ roadmapId: string }>> {
  const r = await activateDraft(sessionId, file);
  if (!r.ok) return { ok: false, error: r.error, errors: r.errors };
  refresh();
  return ok(r.data);
}
