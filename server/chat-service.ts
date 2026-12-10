import "server-only";

import { and, asc, count, eq, gt, lte } from "drizzle-orm";
import { z } from "zod";

import type { ChatMessage } from "@/lib/ai";
import type { TutorMemory } from "@/lib/ai/prompts";
import { notesToText, sectionTitle } from "@/lib/notes-format";
import {
  detectImageType,
  isImageMediaType,
  MAX_HISTORY_IMAGES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  type ImageMediaType,
} from "@/lib/attachments";
import { db, schema } from "@/server/db";
import { loadNotesForNodes, loadNodeMemory } from "@/server/memory";
import { loadRoadmap, type NodeView, type RoadmapDetail } from "@/server/queries/roadmaps";

const { chatSessions, messages, nodes } = schema;

export const idSchema = z.uuid();

export const contentSchema = z.string().trim().max(20_000, "Pesan terlalu panjang (maks. 20.000 karakter).");

export type UploadedImage = { mediaType: ImageMediaType; data: Buffer };

/** Gambar dari klien (base64). Jenis file dicek dari isinya, bukan dari klaim klien. */
export const imagesSchema = z
  .array(z.object({ mediaType: z.string(), data: z.base64() }))
  .max(MAX_IMAGES_PER_MESSAGE, `Maksimal ${MAX_IMAGES_PER_MESSAGE} gambar per pesan.`)
  .transform((items, ctx): UploadedImage[] => {
    const out: UploadedImage[] = [];
    for (const item of items) {
      const data = Buffer.from(item.data, "base64");
      const detected = detectImageType(data);
      if (!detected || !isImageMediaType(item.mediaType)) {
        ctx.addIssue({ code: "custom", message: "Hanya gambar PNG, JPEG, WebP, atau GIF yang didukung." });
        return z.NEVER;
      }
      if (data.length > MAX_IMAGE_BYTES) {
        ctx.addIssue({ code: "custom", message: `Gambar terlalu besar (maks. ${MAX_IMAGE_BYTES / 1024 / 1024} MB).` });
        return z.NEVER;
      }
      out.push({ mediaType: detected, data });
    }
    return out;
  });

export function makeTitle(content: string, imageCount = 0): string {
  const oneLine = content.replace(/\s+/g, " ").trim() || (imageCount ? "Gambar" : "Sesi baru");
  return oneLine.length > 80 ? `${oneLine.slice(0, 77)}…` : oneLine;
}

export type TutorTarget = { roadmap: RoadmapDetail; node: NodeView };

/**
 * Node yang boleh dipelajari lewat chat, atau pesan error.
 * Node terkunci (mode berurutan, prasyarat belum dikuasai) tidak bisa dipelajari (SPEC §3.2).
 */
export async function getTutorTarget(nodeId: string): Promise<TutorTarget | { error: string }> {
  if (!idSchema.safeParse(nodeId).success) return { error: "ID node tidak valid." };
  const [row] = await db.select({ roadmapId: nodes.roadmapId }).from(nodes).where(eq(nodes.id, nodeId));
  const roadmap = row ? await loadRoadmap(row.roadmapId) : null;
  const node = roadmap?.nodesById[nodeId];
  if (!roadmap || !node) return { error: "Node tidak ditemukan." };
  if (node.access.locked) {
    return { error: "Node ini masih terkunci: kuasai dulu prasyaratnya, atau ganti roadmap ke mode bebas." };
  }
  return { roadmap, node };
}

/** Sesi yang ada beserta node-nya, atau pesan error. */
export async function getSession(sessionId: string) {
  if (!idSchema.safeParse(sessionId).success) return { error: "ID sesi tidak valid." } as const;
  const session = await db.query.chatSessions.findFirst({
    where: eq(chatSessions.id, sessionId),
    columns: { id: true, kind: true, nodeId: true, createdAt: true },
  });
  if (!session) return { error: "Sesi tidak ditemukan." } as const;
  return { session } as const;
}

/** Urutan sesi di antara sesi-sesi node-nya (1 = sesi pertama). */
export async function sessionNumber(nodeId: string, sessionCreatedAt: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(chatSessions)
    .where(and(eq(chatSessions.nodeId, nodeId), lte(chatSessions.createdAt, sessionCreatedAt)));
  return Math.max(1, row?.n ?? 1);
}

/**
 * Pesan pertama di node yang belum mulai: status menjadi "Sedang dipelajari" (otomatis, tercatat di riwayat).
 * Status lain tidak disentuh; perubahan berikutnya ditentukan uji akhir (tahap 3).
 */
export async function markNodeStarted(nodeId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(nodes)
      .set({ status: "sedang_dipelajari", statusSource: "otomatis" })
      .where(and(eq(nodes.id, nodeId), eq(nodes.status, "belum_mulai")))
      .returning({ id: nodes.id });
    if (!updated) return false;
    await tx.insert(schema.nodeStatusChanges).values({
      nodeId,
      fromStatus: "belum_mulai",
      toStatus: "sedang_dipelajari",
      source: "otomatis",
      reason: "Mulai belajar lewat chat tutor",
    });
    return true;
  });
}

/** Riwayat sesi untuk dikirim ke AI, termasuk gambar (hanya yang terbaru, lihat MAX_HISTORY_IMAGES). */
export async function loadHistory(sessionId: string, after?: Date | null): Promise<ChatMessage[]> {
  const rows = await db.query.messages.findMany({
    where: after ? and(eq(messages.sessionId, sessionId), gt(messages.createdAt, after)) : eq(messages.sessionId, sessionId),
    orderBy: [asc(messages.createdAt)],
    with: {
      attachments: {
        columns: { mediaType: true, data: true },
        orderBy: [asc(schema.messageAttachments.createdAt)],
      },
    },
  });
  let budget = MAX_HISTORY_IMAGES;
  const history: ChatMessage[] = [];
  // Dari pesan terbaru ke terlama: gambar lama di luar batas diganti teks penanda.
  for (const m of rows.toReversed()) {
    const images = m.attachments.filter((a) => isImageMediaType(a.mediaType));
    const kept = images.slice(0, Math.max(0, budget));
    budget -= kept.length;
    const dropped = images.length - kept.length;
    history.push({
      role: m.role,
      content: dropped ? [m.content, `[${dropped} gambar lama tidak disertakan]`].filter(Boolean).join("\n\n") : m.content,
      images: kept.map((a) => ({ mediaType: a.mediaType as ImageMediaType, data: a.data })),
    });
  }
  return history.reverse();
}

const MAX_PREREQ_NOTES_CHARS = 3000;

/** Ingatan tutor: catatan node, kesalahan aktif, dan catatan node prasyarat (SPEC §5, §8). */
export async function loadTutorMemory(roadmap: RoadmapDetail, node: NodeView): Promise<TutorMemory> {
  const [memory, prereqRows] = await Promise.all([
    loadNodeMemory(
      node.id,
      node.outcomes.map((o) => o.id),
    ),
    loadNotesForNodes(node.prerequisiteIds),
  ]);
  const notes = notesToText(
    memory.sections.map((s) => ({
      number: s.number,
      title: sectionTitle(s.number, node.outcomes[s.number - 1]?.statement),
      content: s.content,
      aiAdditions: s.aiAdditions,
    })),
  );
  const prerequisiteNotes = node.prerequisiteIds
    .map((id) => {
      const text = prereqRows
        .filter((r) => r.nodeId === id)
        .map((r) => [r.content, r.aiAdditions].filter(Boolean).join("\n\n"))
        .join("\n\n")
        .trim();
      return { title: roadmap.nodesById[id]?.title ?? "", notes: text.slice(0, MAX_PREREQ_NOTES_CHARS) };
    })
    .filter((p) => p.title && p.notes);
  return {
    notes,
    activeMistakes: memory.mistakes
      .filter((m) => m.status === "aktif")
      .map((m) => ({ number: m.number, description: m.description, correction: m.correction })),
    prerequisiteNotes,
  };
}
