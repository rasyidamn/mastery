import { eq } from "drizzle-orm";

import { PLANNER_CHAT_SYSTEM, plannerContextBlock } from "@/lib/ai/planner-prompts";
import type { ChatStreamEvent } from "@/lib/chat-stream";
import { getSession, makeTitle } from "@/server/chat-service";
import { beginTurn, jsonError, readChatRequest, streamReply } from "@/server/chat-turn";
import { db, schema } from "@/server/db";
import { readDraftFile, readOutline } from "@/server/planner-service";

/**
 * POST /api/perancang/stream: wawancara pembuat roadmap (SPEC §4). Sama dengan chat tutor
 * (lihat server/chat-turn.ts), tetapi tanpa node dan dengan kerangka saat ini sebagai konteks.
 */
export async function POST(request: Request) {
  const req = await readChatRequest(request);
  if (req instanceof Response) return req;

  const pre: ChatStreamEvent[] = [];
  let sessionId: string;
  if (req.action === "send" && !req.sessionId) {
    const title = makeTitle(req.content, req.images.length);
    sessionId = await db.transaction(async (tx) => {
      const [session] = await tx
        .insert(schema.chatSessions)
        .values({ kind: "perancang", title })
        .returning({ id: schema.chatSessions.id });
      await tx.insert(schema.roadmapDrafts).values({ sessionId: session.id });
      return session.id;
    });
    pre.push({ type: "session", sessionId, title });
  } else {
    sessionId = req.sessionId!;
    const found = await getSession(sessionId);
    if ("error" in found) return jsonError(404, found.error ?? "Sesi tidak valid.");
    if (found.session.kind !== "perancang") return jsonError(404, "Sesi tidak ditemukan.");
  }

  const turn = await beginTurn(sessionId, req, pre);
  if (turn instanceof Response) return turn;

  return streamReply({
    request,
    sessionId,
    nodeId: null,
    purpose: "perancang",
    abort: turn.abort,
    pre,
    system: async () => {
      const draft = await db.query.roadmapDrafts.findFirst({ where: eq(schema.roadmapDrafts.sessionId, sessionId) });
      return (
        PLANNER_CHAT_SYSTEM +
        plannerContextBlock({
          outline: readOutline(draft?.outline),
          detailed: !!readDraftFile(draft?.file),
          activated: !!draft?.roadmapId,
        })
      );
    },
  });
}
