import "server-only";

import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_MESSAGE } from "@/lib/attachments";
import type { ChatStreamEvent } from "@/lib/chat-stream";
import { activeStreams } from "@/server/active-streams";
import { summaryContextBlock } from "@/lib/ai/summary-prompts";
import { loadAIContext } from "@/server/chat-memory";
import { contentSchema, idSchema, imagesSchema, type UploadedImage } from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { toMessageDTO } from "@/server/queries/sessions";
import { aiTaskFor, recordUsage, type UsagePurpose } from "@/server/usage";

/**
 * Bagian bersama route streaming chat (tutor & perancang roadmap): validasi permintaan,
 * menyimpan giliran user, lalu mengalirkan jawaban AI sebagai NDJSON (lihat ChatStreamEvent).
 */

const { chatSessions, messages, messageAttachments } = schema;

export const chatRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("send"),
      sessionId: idSchema.optional(),
      nodeId: idSchema.optional(),
      content: contentSchema,
      images: imagesSchema.default([]),
    })
    .refine((r) => r.content.length > 0 || r.images.length > 0, { path: ["content"], message: "Pesan tidak boleh kosong." }),
  z.object({ action: z.literal("retry"), sessionId: idSchema }),
  z.object({ action: z.literal("regenerate"), sessionId: idSchema }),
]);
export type ChatRequest = z.infer<typeof chatRequestSchema>;

const MAX_BODY_BYTES = Math.ceil((MAX_IMAGES_PER_MESSAGE * MAX_IMAGE_BYTES * 4) / 3) + 1024 * 1024;

export const jsonError = (status: number, error: string) => Response.json({ error }, { status });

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

/** Baca & validasi body permintaan. Mengembalikan Response bila tidak valid. */
export async function readChatRequest(request: Request): Promise<ChatRequest | Response> {
  if (!sameOrigin(request)) return jsonError(403, "Permintaan ditolak.");
  // Gambar dikirim sebagai base64 (±4/3 ukuran asli); tolak body yang jelas kebesaran.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return jsonError(413, "Lampiran terlalu besar.");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "Permintaan tidak valid.");
  }
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const own = ["content", "images", "nodeId"].includes(String(issue.path[0]));
    return jsonError(400, own ? issue.message : "Permintaan tidak valid.");
  }
  return parsed.data;
}

/**
 * Kunci sesi untuk satu jawaban, lalu simpan giliran user (send) atau siapkan coba lagi / buat ulang.
 * Mengembalikan Response bila ditolak; lock dilepas otomatis saat ditolak.
 */
export async function beginTurn(
  sessionId: string,
  req: ChatRequest,
  pre: ChatStreamEvent[],
): Promise<{ abort: AbortController } | Response> {
  if (activeStreams.has(sessionId)) {
    return jsonError(409, "AI masih menyusun jawaban untuk sesi ini (mungkin di tab lain). Tunggu sebentar.");
  }
  const abort = new AbortController();
  activeStreams.set(sessionId, abort);
  const bail = (status: number, error: string) => {
    activeStreams.delete(sessionId);
    return jsonError(status, error);
  };

  try {
    if (req.action === "send") {
      const images: UploadedImage[] = req.images;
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
  return { abort };
}

/**
 * Alirkan jawaban AI untuk sesi ini. Jawaban disimpan setelah selesai; bila dihentikan, teks sejauh ini
 * tetap disimpan. Pemakaian token dicatat. `system` boleh berupa fungsi async (dihitung setelah giliran
 * user tersimpan).
 */
export function streamReply(opts: {
  request: Request;
  sessionId: string;
  nodeId: string | null;
  purpose: UsagePurpose;
  abort: AbortController;
  pre: ChatStreamEvent[];
  system: () => Promise<string>;
}): Response {
  const { request, sessionId, nodeId, purpose, abort, pre } = opts;
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();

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
        const [{ history, summary }, baseSystem] = await Promise.all([
          loadAIContext(sessionId, { nodeId, signal: abort.signal }),
          opts.system(),
        ]);
        const system = summary ? `${baseSystem}\n\n${summaryContextBlock(summary)}` : baseSystem;
        ai = getAI(aiTaskFor(purpose));
        send({ type: "start", provider: ai.name, model: ai.model });
        for await (const delta of ai.chatStream(history, system, {
          signal: abort.signal,
          onUsage: (u) => (usage = u),
          conversationId: sessionId,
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
        logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, purpose);
        send({ type: "error", error: aiErr.message, code: aiErr.code });
      } finally {
        if (usage && ai) await recordUsage(usage, { purpose, provider: ai.name, sessionId, nodeId, outcome });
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
