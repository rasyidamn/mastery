"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { saveNoteSection, updateNotesFromSession } from "@/server/notes-service";
import { cancelTest, requestHint, saveAnswer, startTest, submitTest } from "@/server/test-service";

/*
 * Tanpa auth: aplikasi satu pengguna yang hanya bisa diakses lewat Tailscale/LAN (lihat README).
 * Semua keputusan status ada di server/test-service.ts & server/notes-service.ts.
 */

const refresh = () => revalidatePath("/", "layout");

export async function startTestAction(nodeId: string, sessionId: string | null): Promise<ActionResult<{ attemptId: string }>> {
  const r = await startTest(nodeId, sessionId);
  if (!r.ok) return fail(r.error);
  refresh();
  return ok(r.data);
}

export async function saveAnswerAction(itemId: string, answer: string): Promise<ActionResult> {
  const r = await saveAnswer(itemId, z.string().parse(answer));
  return r.ok ? ok(undefined) : fail(r.error);
}

export async function requestHintAction(itemId: string, draft: string): Promise<ActionResult<{ hint: string }>> {
  const r = await requestHint(itemId, z.string().parse(draft));
  return r.ok ? ok(r.data) : fail(r.error);
}

export async function cancelTestAction(attemptId: string): Promise<ActionResult<{ nodeId: string }>> {
  const r = await cancelTest(attemptId);
  if (!r.ok) return fail(r.error);
  refresh();
  return ok(r.data);
}

const answersSchema = z.record(z.uuid(), z.string());

export async function submitTestAction(attemptId: string, answers: Record<string, string>): Promise<ActionResult> {
  const parsed = answersSchema.safeParse(answers);
  if (!parsed.success) return fail("Jawaban tidak valid.");
  const r = await submitTest(attemptId, parsed.data);
  if (!r.ok) return fail(r.error);
  refresh();
  return ok(undefined);
}

export async function updateNotesAction(
  sessionId: string,
): Promise<ActionResult<{ nodeId: string; sections: number; newMistakes: number; resolvedMistakes: number }>> {
  const r = await updateNotesFromSession(sessionId);
  if (!r.ok) return fail(r.error);
  refresh();
  return ok(r.data);
}

export async function saveNoteAction(nodeId: string, outcomeId: string | null, content: string): Promise<ActionResult> {
  const r = await saveNoteSection(nodeId, outcomeId, z.string().parse(content));
  if (!r.ok) return fail(r.error);
  refresh();
  return ok(undefined);
}
