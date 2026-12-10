"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { activeStreams } from "@/server/active-streams";
import { db, schema } from "@/server/db";

const idSchema = z.uuid();

/** Hentikan jawaban AI yang sedang dialirkan. Teks sejauh ini tetap disimpan oleh route stream. */
export async function stopReply(sessionId: string): Promise<ActionResult> {
  if (!idSchema.safeParse(sessionId).success) return fail("ID sesi tidak valid.");
  const ctrl = activeStreams.get(sessionId);
  if (!ctrl) return fail("Tidak ada jawaban yang sedang berjalan.");
  ctrl.abort();
  return ok(undefined);
}

export async function renameSession(sessionId: string, rawTitle: string): Promise<ActionResult> {
  const title = z.string().trim().min(1, "Judul tidak boleh kosong.").max(120).safeParse(rawTitle);
  if (!title.success) return fail(title.error.issues[0].message);
  if (!idSchema.safeParse(sessionId).success) return fail("ID sesi tidak valid.");
  await db.update(schema.chatSessions).set({ title: title.data }).where(eq(schema.chatSessions.id, sessionId));
  revalidatePath("/", "layout");
  return ok(undefined);
}
