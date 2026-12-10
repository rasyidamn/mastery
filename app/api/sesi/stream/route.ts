import { TUTOR_SYSTEM_PROMPT, tutorContextBlock } from "@/lib/ai/prompts";
import type { ChatStreamEvent } from "@/lib/chat-stream";
import {
  getSession,
  getTutorTarget,
  loadTutorMemory,
  makeTitle,
  markNodeStarted,
  sessionNumber,
} from "@/server/chat-service";
import { beginTurn, jsonError, readChatRequest, streamReply } from "@/server/chat-turn";
import { db, schema } from "@/server/db";

/**
 * POST /api/sesi/stream: kirim pesan / coba lagi / buat ulang jawaban tutor, lalu alirkan
 * jawaban AI sebagai NDJSON (lihat ChatStreamEvent dan server/chat-turn.ts).
 */
export async function POST(request: Request) {
  const req = await readChatRequest(request);
  if (req instanceof Response) return req;

  // Validasi sebelum stream dimulai, agar error bisa dikembalikan sebagai status HTTP.
  const pre: ChatStreamEvent[] = [];
  let sessionId: string;
  let nodeId: string;
  let sessionCreatedAt: Date;
  if (req.action === "send" && !req.sessionId) {
    if (!req.nodeId) return jsonError(400, "Node belum dipilih.");
    nodeId = req.nodeId;
    const target = await getTutorTarget(nodeId);
    if ("error" in target) return jsonError(409, target.error);
    const title = makeTitle(req.content, req.images.length);
    const [session] = await db
      .insert(schema.chatSessions)
      .values({ kind: "tutor", nodeId, title })
      .returning({ id: schema.chatSessions.id, createdAt: schema.chatSessions.createdAt });
    sessionId = session.id;
    sessionCreatedAt = session.createdAt;
    pre.push({ type: "session", sessionId, title });
  } else {
    sessionId = req.sessionId!;
    const found = await getSession(sessionId);
    if ("error" in found) return jsonError(404, found.error ?? "Sesi tidak valid.");
    if (found.session.kind !== "tutor" || !found.session.nodeId) return jsonError(404, "Sesi tidak ditemukan.");
    nodeId = found.session.nodeId;
    sessionCreatedAt = found.session.createdAt;
  }

  // Cek kunci sekali lagi (sesi lama di node yang kini terkunci tetap bisa dibaca, tetapi tidak dilanjutkan).
  const target = await getTutorTarget(nodeId);
  if ("error" in target) return jsonError(409, target.error);

  const turn = await beginTurn(sessionId, req, pre);
  if (turn instanceof Response) return turn;
  if (req.action === "send") await markNodeStarted(nodeId);

  return streamReply({
    request,
    sessionId,
    nodeId,
    purpose: "tutor",
    abort: turn.abort,
    pre,
    system: async () => {
      // Dimuat ulang setelah giliran user tersimpan: status node bisa baru saja berubah.
      const fresh = await getTutorTarget(nodeId);
      const { roadmap, node } = "error" in fresh ? target : fresh;
      const [number, memory] = await Promise.all([sessionNumber(nodeId, sessionCreatedAt), loadTutorMemory(roadmap, node)]);
      return TUTOR_SYSTEM_PROMPT + tutorContextBlock(roadmap, node, number, memory);
    },
  });
}
