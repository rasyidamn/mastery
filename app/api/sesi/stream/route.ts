import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import { TUTOR_SYSTEM_PROMPT, tutorContextBlock } from "@/lib/ai/prompts";
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_MESSAGE } from "@/lib/attachments";
import type { ChatStreamEvent } from "@/lib/chat-stream";
import { activeStreams } from "@/server/active-streams";
import {
  contentSchema,
  getSession,
  getTutorTarget,
  idSchema,
  imagesSchema,
  loadHistory,
  loadTutorMemory,
  makeTitle,
  markNodeStarted,
  sessionNumber,
} from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { toMessageDTO } from "@/server/queries/sessions";
import { recordUsage } from "@/server/usage";

const { chatSessions, messages, messageAttachments } = schema;

const requestSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("send"),
      sessionId: idSchema.optional(),
      nodeId: idSchema.optional(),
      content: contentSchema,
      images: imagesSchema.default([]),
    })
    .refine((r) => r.content.length > 0 || r.images.length > 0, { path: ["content"], message: "Pesan tidak boleh kosong." })
    .refine((r) => r.sessionId || r.nodeId, { path: ["nodeId"], message: "Node belum dipilih." }),
  z.object({ action: z.literal("retry"), sessionId: idSchema }),
  z.object({ action: z.literal("regenerate"), sessionId: idSchema }),
]);

const MAX_BODY_BYTES = Math.ceil((MAX_IMAGES_PER_MESSAGE * MAX_IMAGE_BYTES * 4) / 3) + 1024 * 1024;

const json = (status: number, error: string) => Response.json({ error }, { status });

/** Tolak permintaan lintas situs (route handler tidak punya proteksi CSRF bawaan seperti Server Action). */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * POST /api/sesi/stream: kirim pesan / coba lagi / buat ulang jawaban tutor, lalu alirkan
 * jawaban AI sebagai NDJSON (lihat ChatStreamEvent). Jawaban disimpan setelah selesai;
 * bila dihentikan, teks sejauh ini tetap disimpan. Pemakaian token dicatat di ai_usage.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json(403, "Permintaan ditolak.");
  // Gambar dikirim sebagai base64 (±4/3 ukuran asli); tolak body yang jelas kebesaran.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json(413, "Lampiran terlalu besar.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, "Permintaan tidak valid.");
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const own = ["content", "images", "nodeId"].includes(String(issue.path[0]));
    return json(400, own ? issue.message : "Permintaan tidak valid.");
  }
  const req = parsed.data;

  // Validasi sebelum stream dimulai, agar error bisa dikembalikan sebagai status HTTP.
  const pre: ChatStreamEvent[] = [];
  let sessionId: string;
  let nodeId: string;
  let sessionCreatedAt: Date;
  if (req.action === "send" && !req.sessionId) {
    nodeId = req.nodeId!;
    const target = await getTutorTarget(nodeId);
    if ("error" in target) return json(409, target.error);
    const title = makeTitle(req.content, req.images.length);
    const [session] = await db
      .insert(chatSessions)
      .values({ nodeId, title })
      .returning({ id: chatSessions.id, createdAt: chatSessions.createdAt });
    sessionId = session.id;
    sessionCreatedAt = session.createdAt;
    pre.push({ type: "session", sessionId, title });
  } else {
    sessionId = req.sessionId!;
    const found = await getSession(sessionId);
    if ("error" in found) return json(404, found.error ?? "Sesi tidak valid.");
    nodeId = found.session.nodeId;
    sessionCreatedAt = found.session.createdAt;
  }

  // Cek kunci sekali lagi (sesi lama di node yang kini terkunci tetap bisa dibaca, tetapi tidak dilanjutkan).
  const initialTarget = await getTutorTarget(nodeId);
  if ("error" in initialTarget) return json(409, initialTarget.error);

  if (activeStreams.has(sessionId)) {
    return json(409, "AI masih menyusun jawaban untuk sesi ini (mungkin di tab lain). Tunggu sebentar.");
  }
  const abort = new AbortController();
  activeStreams.set(sessionId, abort);
  const bail = (status: number, error: string) => {
    activeStreams.delete(sessionId);
    return json(status, error);
  };

  let target = initialTarget;
  try {
    if (req.action === "send") {
      const images = req.images;
      const { msg, saved } = await db.transaction(async (tx) => {
        const [msg] = await tx.insert(messages).values({ sessionId, role: "user", content: req.content }).returning();
        const saved = images.length
          ? await tx
              .insert(messageAttachments)
              .values(images.map((img) => ({ messageId: msg.id, mediaType: img.mediaType, size: img.data.length, data: img.data })))
              .returning({ id: messageAttachments.id, mediaType: messageAttachments.mediaType })
          : [];
        await tx.update(chatSessions).set({ updatedAt: new Date() }).where(eq(chatSessions.id, sessionId));
        return { msg, saved };
      });
      pre.push({ type: "user", message: toMessageDTO(msg, saved) });
      if (await markNodeStarted(nodeId)) {
        target = { ...target, node: { ...target.node, status: "sedang_dipelajari" } };
      }
    } else {
      const last = await db.query.messages.findFirst({
        where: eq(messages.sessionId, sessionId),
        orderBy: [desc(messages.createdAt)],
      });
      if (!last) return bail(409, "Sesi ini belum berisi pesan.");
      if (req.action === "regenerate") {
        if (last.role !== "assistant") return bail(409, "Tidak ada jawaban AI untuk dibuat ulang.");
        await db.delete(messages).where(eq(messages.id, last.id));
        pre.push({ type: "removed", messageId: last.id });
      } else if (last.role !== "user") {
        return bail(409, "Pesan terakhir sudah dijawab AI.");
      }
    }
  } catch (err) {
    activeStreams.delete(sessionId);
    throw err;
  }

  request.signal.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();
  const [number, memory] = await Promise.all([
    sessionNumber(nodeId, sessionCreatedAt),
    loadTutorMemory(target.roadmap, target.node),
  ]);
  const system = TUTOR_SYSTEM_PROMPT + tutorContextBlock(target.roadmap, target.node, number, memory);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (ev: ChatStreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
        } catch {
          open = false;
        }
      };

      let ai: AIProvider | null = null;
      let usage: AIUsage | null = null;
      let outcome: "done" | "stopped" | "error" = "error";
      let text = "";
      try {
        pre.forEach(send);
        const history = await loadHistory(sessionId);
        ai = getAI();
        send({ type: "start", provider: ai.name, model: ai.model });
        for await (const delta of ai.chatStream(history, system, {
          signal: abort.signal,
          onUsage: (u) => (usage = u),
        })) {
          text += delta;
          send({ type: "delta", text: delta });
        }

        const content = text.trim();
        const model = (usage as AIUsage | null)?.model ?? ai.model;
        if (abort.signal.aborted) {
          outcome = "stopped";
          const saved = content
            ? (await db.insert(messages).values({ sessionId, role: "assistant", content, aiProvider: ai.name, aiModel: model }).returning())[0]
            : null;
          send({ type: "stopped", message: saved ? toMessageDTO(saved) : null });
        } else {
          if (!content) throw new AIError("invalid_output", "AI mengembalikan jawaban kosong. Coba lagi.", "Jawaban kosong");
          const [saved] = await db
            .insert(messages)
            .values({ sessionId, role: "assistant", content, aiProvider: ai.name, aiModel: model })
            .returning();
          outcome = "done";
          send({ type: "done", message: toMessageDTO(saved) });
        }
        await db.update(chatSessions).set({ updatedAt: new Date() }).where(eq(chatSessions.id, sessionId));
      } catch (err) {
        const aiErr =
          err instanceof AIError ? err : new AIError("unknown", "Terjadi kesalahan tak terduga saat menghubungi AI.", String(err));
        logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, "tutor");
        send({ type: "error", error: aiErr.message, code: aiErr.code });
      } finally {
        if (usage && ai) await recordUsage(usage, { purpose: "tutor", provider: ai.name, sessionId, nodeId, outcome });
        activeStreams.delete(sessionId);
        revalidatePath("/", "layout");
        open = false;
        try {
          controller.close();
        } catch {
          /* sudah ditutup */
        }
      }
    },
    cancel() {
      // Klien memutus koneksi (tombol Stop / tab ditutup).
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
