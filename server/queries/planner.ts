import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { db, schema } from "@/server/db";
import { readDraftFile, readOutline } from "@/server/planner-service";

const { chatSessions, roadmapDrafts } = schema;

export type PlannerStage = "wawancara" | "kerangka" | "tinjau" | "aktif";

function stageOf(d: { outline: unknown; file: unknown; roadmapId: string | null }): PlannerStage {
  if (d.roadmapId) return "aktif";
  if (readDraftFile(d.file)) return "tinjau";
  if (readOutline(d.outline)) return "kerangka";
  return "wawancara";
}

/** Sesi perancang beserta pesan dan drafnya. */
export async function getPlanner(id: string) {
  await connection();
  if (!z.uuid().safeParse(id).success) return null;
  const session = await db.query.chatSessions.findFirst({
    where: and(eq(chatSessions.id, id), eq(chatSessions.kind, "perancang")),
    with: {
      draft: true,
      messages: {
        orderBy: [schema.messages.createdAt],
        with: { attachments: { columns: { id: true, mediaType: true } } },
      },
    },
  });
  if (!session?.draft) return null;
  const outline = readOutline(session.draft.outline);
  const file = readDraftFile(session.draft.file);
  return { ...session, outline, file, roadmapId: session.draft.roadmapId, stage: stageOf(session.draft) };
}

/** Draf roadmap yang belum diaktifkan (untuk beranda). */
export async function listOpenDrafts() {
  await connection();
  const rows = await db
    .select({
      id: chatSessions.id,
      title: chatSessions.title,
      updatedAt: chatSessions.updatedAt,
      outline: roadmapDrafts.outline,
      file: roadmapDrafts.file,
    })
    .from(roadmapDrafts)
    .innerJoin(chatSessions, eq(chatSessions.id, roadmapDrafts.sessionId))
    .where(isNull(roadmapDrafts.roadmapId))
    .orderBy(desc(chatSessions.updatedAt))
    .limit(10);
  return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updatedAt, stage: stageOf({ ...r, roadmapId: null }) }));
}
