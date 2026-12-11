import "server-only";

import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import { AIError, getAI, logAIError, type AIProvider, type AIUsage } from "@/lib/ai";
import { transcriptText } from "@/lib/ai/notes-prompts";
import { DETAIL_SYSTEM, detailPrompt, OUTLINE_SYSTEM, outlinePrompt } from "@/lib/ai/planner-prompts";
import { BLOOM_LEVELS, ROADMAP_MODES } from "@/lib/roadmap/constants";
import { parseRoadmapFile, ROADMAP_FILE_VERSION, type RoadmapFile } from "@/lib/roadmap/format";
import {
  assembleRoadmapFile,
  nodeDetailProblems,
  normalizeOutline,
  outlineProblems,
  outlineSchema,
  phaseDetailSchema,
  type Outline,
  type PhaseDetail,
} from "@/lib/roadmap/outline";
import { idSchema } from "@/server/chat-service";
import { db, schema } from "@/server/db";
import { insertRoadmapFile } from "@/server/roadmap-store";
import { aiTaskFor, recordUsage, type UsagePurpose } from "@/server/usage";

const { roadmapDrafts, chatSessions, messages } = schema;

export type PlannerResult<T> = { ok: true; data: T } | { ok: false; error: string; errors?: string[] };
const fail = (error: string, errors?: string[]) => ({ ok: false, error, errors }) as const;

/**
 * Bentuk draf yang longgar (tanpa aturan isi) untuk membaca/menyimpan draf yang mungkin belum valid.
 * Aturan lengkap baru dicek saat diaktifkan (parseRoadmapFile).
 */
export const draftFileSchema = z.object({
  version: z.literal(ROADMAP_FILE_VERSION),
  roadmap: z.object({
    title: z.string().max(500),
    goal: z.string().max(5000),
    finalOutcomes: z.array(z.string().max(1000)).max(50),
    mode: z.enum(ROADMAP_MODES),
    phases: z
      .array(
        z.object({
          title: z.string().max(500),
          description: z.string().max(5000),
          nodes: z
            .array(
              z.object({
                key: z.string().max(100),
                title: z.string().max(500),
                summary: z.string().max(5000),
                practice: z.string().max(10000),
                estimateMinutes: z.number().int().nullable().optional(),
                prerequisites: z.array(z.string().max(100)).max(100),
                outcomes: z
                  .array(
                    z.object({
                      statement: z.string().max(1000),
                      bloom: z.enum(BLOOM_LEVELS),
                      passCriteria: z.string().max(5000),
                    }),
                  )
                  .max(20),
              }),
            )
            .max(200),
        }),
      )
      .max(30),
  }),
});

export function readOutline(value: unknown): Outline | null {
  const r = outlineSchema.safeParse(value);
  return r.success ? r.data : null;
}

export function readDraftFile(value: unknown): RoadmapFile | null {
  const r = draftFileSchema.safeParse(value);
  return r.success ? (r.data as RoadmapFile) : null;
}

/** Sesi perancang beserta drafnya. */
async function loadPlanner(sessionId: string) {
  if (!idSchema.safeParse(sessionId).success) return null;
  const session = await db.query.chatSessions.findFirst({
    where: eq(chatSessions.id, sessionId),
    with: { draft: true },
  });
  if (!session || session.kind !== "perancang" || !session.draft) return null;
  return { session, draft: session.draft };
}

async function transcriptOf(sessionId: string) {
  const [session] = await db.select({ summary: chatSessions.summary }).from(chatSessions).where(eq(chatSessions.id, sessionId));
  const rows = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(asc(messages.createdAt));
  return { hasReply: rows.some((m) => m.role === "assistant"), text: transcriptText(rows, 60_000, session?.summary) };
}

/** Panggil AI dan catat pemakaiannya. */
async function callAI<T>(purpose: UsagePurpose, sessionId: string, fn: (ai: AIProvider, onUsage: (u: AIUsage) => void) => Promise<T>) {
  let ai: AIProvider | null = null;
  let usage: AIUsage | null = null;
  try {
    ai = getAI(aiTaskFor(purpose));
    const data = await fn(ai, (u) => (usage = u));
    if (usage) await recordUsage(usage, { purpose, provider: ai.name, sessionId, outcome: "done" });
    return { ok: true as const, data };
  } catch (err) {
    const aiErr = err instanceof AIError ? err : new AIError("unknown", "Terjadi kesalahan tak terduga saat menghubungi AI.", String(err));
    logAIError(aiErr, { provider: ai?.name ?? "-", model: ai?.model }, purpose);
    if (usage && ai) await recordUsage(usage, { purpose, provider: ai.name, sessionId, outcome: "error" });
    return { ok: false as const, error: aiErr.message };
  }
}

/**
 * Langkah 2 (SPEC §4): susun kerangka dari wawancara (atau susun ulang sesuai revisi di chat).
 * Kerangka yang berubah membuat perincian lama dibuang.
 */
export async function generateOutline(sessionId: string): Promise<PlannerResult<{ outline: Outline }>> {
  const planner = await loadPlanner(sessionId);
  if (!planner) return fail("Sesi perancang tidak ditemukan.");
  if (planner.draft.roadmapId) return fail("Roadmap dari sesi ini sudah diaktifkan.");
  const transcript = await transcriptOf(sessionId);
  if (!transcript.hasReply) return fail("Mulai wawancara dulu sebelum menyusun kerangka.");
  const current = readOutline(planner.draft.outline);

  let problems: string[] = [];
  let outline: Outline | null = null;
  // Satu kali perbaikan bila kerangka bermasalah (mis. prasyarat berputar).
  for (let attempt = 0; attempt < 2 && !outline; attempt++) {
    const r = await callAI("perancang_kerangka", sessionId, (ai, onUsage) =>
      ai.chatJSON([{ role: "user", content: outlinePrompt(transcript.text, current, problems) }], OUTLINE_SYSTEM, outlineSchema, {
        onUsage,
        conversationId: sessionId,
      }),
    );
    if (!r.ok) return fail(r.error);
    const normalized = normalizeOutline(r.data);
    problems = outlineProblems(normalized);
    if (!problems.length) outline = normalized;
  }
  if (!outline) return fail("Kerangka dari AI masih bermasalah. Coba susun lagi.", problems);

  await db
    .update(roadmapDrafts)
    .set({ outline, file: null, updatedAt: new Date() })
    .where(eq(roadmapDrafts.id, planner.draft.id));
  await db.update(chatSessions).set({ title: outline.title.slice(0, 120), updatedAt: new Date() }).where(eq(chatSessions.id, sessionId));
  return { ok: true, data: { outline } };
}

async function detailPhase(sessionId: string, outline: Outline, phaseIndex: number, transcript: string) {
  const keys = new Set(outline.phases[phaseIndex].nodes.map((n) => n.key));
  let problems: string[] = [];
  let last: PhaseDetail | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callAI("perancang_rincian", sessionId, (ai, onUsage) =>
      ai.chatJSON([{ role: "user", content: detailPrompt({ outline, phaseIndex, transcript, problems }) }], DETAIL_SYSTEM, phaseDetailSchema, {
        onUsage,
        conversationId: sessionId,
      }),
    );
    if (!r.ok) return r;
    last = r.data;
    const byKey = new Map(r.data.nodes.map((n) => [n.key.trim(), n]));
    problems = [...keys].flatMap((k) => {
      const n = byKey.get(k);
      return n ? nodeDetailProblems(n).map((p) => `node ${k}: ${p}`) : [`node ${k} belum dirinci`];
    });
    if (!problems.length) break;
  }
  // Sisa masalah ditampilkan di halaman tinjau untuk diperbaiki pelajar.
  return { ok: true as const, data: last! };
}

/**
 * Langkah 3 (SPEC §4): rinci setiap node (capaian, Bloom, kriteria lulus, latihan, waktu), per fase secara paralel.
 * Hasilnya draf dalam format berkas roadmap yang siap ditinjau.
 */
export async function generateDetails(sessionId: string): Promise<PlannerResult<{ problems: number }>> {
  const planner = await loadPlanner(sessionId);
  if (!planner) return fail("Sesi perancang tidak ditemukan.");
  if (planner.draft.roadmapId) return fail("Roadmap dari sesi ini sudah diaktifkan.");
  const outline = readOutline(planner.draft.outline);
  if (!outline) return fail("Susun kerangka dulu sebelum merinci node.");
  const transcript = await transcriptOf(sessionId);

  const results = await Promise.all(outline.phases.map((_, i) => detailPhase(sessionId, outline, i, transcript.text)));
  const failed = results.find((r) => !r.ok);
  if (failed && !failed.ok) return fail(failed.error);
  const details = results.map((r) => (r.ok ? r.data : { nodes: [] }));

  const file = assembleRoadmapFile(outline, details);
  const check = parseRoadmapFile(file);
  await db.update(roadmapDrafts).set({ file, updatedAt: new Date() }).where(eq(roadmapDrafts.id, planner.draft.id));
  return { ok: true, data: { problems: check.ok ? 0 : check.errors.length } };
}

/** Simpan draf hasil tinjau/edit (boleh belum valid). */
export async function saveDraftFile(sessionId: string, input: unknown): Promise<PlannerResult<null>> {
  const planner = await loadPlanner(sessionId);
  if (!planner) return fail("Sesi perancang tidak ditemukan.");
  if (planner.draft.roadmapId) return fail("Roadmap ini sudah diaktifkan; draf tidak bisa diubah lagi.");
  const parsed = draftFileSchema.safeParse(input);
  if (!parsed.success) return fail("Draf tidak valid.");
  await db.update(roadmapDrafts).set({ file: parsed.data, updatedAt: new Date() }).where(eq(roadmapDrafts.id, planner.draft.id));
  return { ok: true, data: null };
}

/** Langkah 4 (SPEC §4): aktifkan draf yang sudah ditinjau. Aturan lengkap format roadmap berlaku di sini. */
export async function activateDraft(sessionId: string, input: unknown): Promise<PlannerResult<{ roadmapId: string }>> {
  const planner = await loadPlanner(sessionId);
  if (!planner) return fail("Sesi perancang tidak ditemukan.");
  if (planner.draft.roadmapId) return { ok: true, data: { roadmapId: planner.draft.roadmapId } };
  const parsed = parseRoadmapFile(input);
  if (!parsed.ok) return fail("Roadmap belum valid. Perbaiki dulu daftar masalahnya.", parsed.errors);

  const roadmapId = await insertRoadmapFile(db, parsed.data);
  await db
    .update(roadmapDrafts)
    .set({ file: parsed.data, roadmapId, updatedAt: new Date() })
    .where(eq(roadmapDrafts.id, planner.draft.id));
  return { ok: true, data: { roadmapId } };
}
