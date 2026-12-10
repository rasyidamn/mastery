import "server-only";

import { asc, desc, eq, sql } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { db, schema } from "@/server/db";

const { chatSessions, messages, nodes, roadmaps } = schema;
const isUuid = (id: string) => z.uuid().safeParse(id).success;

export type AttachmentDTO = {
  id: string;
  mediaType: string;
  /** /api/attachments/<id>, atau blob: URL untuk pesan yang belum tersimpan. */
  url: string;
};

export type MessageDTO = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: AttachmentDTO[];
  aiProvider: string | null;
  aiModel: string | null;
  createdAt: string;
};

export const attachmentUrl = (id: string) => `/api/attachments/${id}`;

export function toMessageDTO(
  m: schema.Message,
  attachments: Pick<schema.MessageAttachment, "id" | "mediaType">[] = [],
): MessageDTO {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    attachments: attachments.map((a) => ({ id: a.id, mediaType: a.mediaType, url: attachmentUrl(a.id) })),
    aiProvider: m.aiProvider,
    aiModel: m.aiModel,
    createdAt: m.createdAt.toISOString(),
  };
}

// Subquery berkorelasi: nama tabel ditulis eksplisit (lihat catatan yang sama di FixLog).
const messageCountSql = sql<number>`(select count(*)::int from messages m where m.session_id = "chat_sessions"."id")`;

export type SessionListItem = { id: string; title: string; updatedAt: Date; messageCount: number };

/** Sesi chat sebuah node, terbaru dulu. */
export async function listNodeSessions(nodeId: string): Promise<SessionListItem[]> {
  await connection();
  if (!isUuid(nodeId)) return [];
  return db
    .select({ id: chatSessions.id, title: chatSessions.title, updatedAt: chatSessions.updatedAt, messageCount: messageCountSql })
    .from(chatSessions)
    .where(eq(chatSessions.nodeId, nodeId))
    .orderBy(desc(chatSessions.updatedAt));
}

/** Sesi beserta semua pesannya (lampiran tanpa data biner). */
export async function getSessionWithMessages(id: string) {
  await connection();
  if (!isUuid(id)) return null;
  const session = await db.query.chatSessions.findFirst({
    where: eq(chatSessions.id, id),
    with: {
      messages: {
        orderBy: [asc(messages.createdAt)],
        with: {
          attachments: {
            columns: { id: true, mediaType: true },
            orderBy: [asc(schema.messageAttachments.createdAt)],
          },
        },
      },
    },
  });
  return session ?? null;
}

/** Sesi yang terakhir dipakai (untuk tombol "Lanjutkan belajar"), di roadmap yang tidak diarsipkan. */
export async function getLatestSession() {
  await connection();
  const [row] = await db
    .select({ id: chatSessions.id, nodeTitle: nodes.title, roadmapTitle: roadmaps.title })
    .from(chatSessions)
    .innerJoin(nodes, eq(nodes.id, chatSessions.nodeId))
    .innerJoin(roadmaps, eq(roadmaps.id, nodes.roadmapId))
    .where(sql`${roadmaps.state} <> 'arsip'`)
    .orderBy(desc(chatSessions.updatedAt))
    .limit(1);
  return row ?? null;
}

/** Satu lampiran beserta datanya (null bila tidak ada). */
export async function getAttachment(id: string) {
  await connection();
  if (!isUuid(id)) return null;
  const row = await db.query.messageAttachments.findFirst({
    where: eq(schema.messageAttachments.id, id),
    columns: { mediaType: true, data: true },
  });
  return row ?? null;
}
