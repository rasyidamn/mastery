import { relations, sql } from "drizzle-orm";
import {
  check,
  customType,
  index,
  boolean,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import {
  BLOOM_LEVELS,
  NODE_STATUSES,
  OUTCOME_STATUSES,
  ROADMAP_MODES,
  ROADMAP_STATES,
  STATUS_SOURCES,
  MISTAKE_SOURCES,
  MISTAKE_STATUSES,
  TEST_STATES,
} from "../../lib/roadmap/constants";

/** Data biner (bytea), dibaca/ditulis sebagai Buffer oleh driver postgres-js. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const roadmapModeEnum = pgEnum("roadmap_mode", ROADMAP_MODES);
export const roadmapStateEnum = pgEnum("roadmap_state", ROADMAP_STATES);
export const nodeStatusEnum = pgEnum("node_status", NODE_STATUSES);
export const outcomeStatusEnum = pgEnum("outcome_status", OUTCOME_STATUSES);
export const statusSourceEnum = pgEnum("status_source", STATUS_SOURCES);
export const bloomLevelEnum = pgEnum("bloom_level", BLOOM_LEVELS);
export const testStateEnum = pgEnum("test_state", TEST_STATES);
export const mistakeStatusEnum = pgEnum("mistake_status", MISTAKE_STATUSES);
export const mistakeSourceEnum = pgEnum("mistake_source", MISTAKE_SOURCES);
export const chatKindEnum = pgEnum("chat_kind", ["tutor", "perancang"]);
export const messageRoleEnum = pgEnum("message_role", ["user", "assistant"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Roadmap: tujuan akhir + capaian akhir, berisi fase-fase berurutan. */
export const roadmaps = pgTable("roadmaps", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  /** Tujuan akhir: apa yang ingin bisa dilakukan. */
  goal: text("goal").notNull(),
  /** Capaian akhir roadmap. */
  finalOutcomes: jsonb("final_outcomes").$type<string[]>().notNull().default([]),
  mode: roadmapModeEnum("mode").notNull().default("berurutan"),
  state: roadmapStateEnum("state").notNull().default("aktif"),
  ...timestamps,
});

export const phases = pgTable(
  "phases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roadmapId: uuid("roadmap_id")
      .notNull()
      .references(() => roadmaps.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    position: integer("position").notNull(),
    ...timestamps,
  },
  (t) => [index("phases_roadmap_idx").on(t.roadmapId, t.position)],
);

/** Node: satu materi kecil. */
export const nodes = pgTable(
  "nodes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roadmapId: uuid("roadmap_id")
      .notNull()
      .references(() => roadmaps.id, { onDelete: "cascade" }),
    phaseId: uuid("phase_id")
      .notNull()
      .references(() => phases.id, { onDelete: "cascade" }),
    /** Kunci dari berkas impor, unik per roadmap; dipakai untuk ekspor/impor ulang. */
    key: text("key").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    /** Latihan/praktik. */
    practice: text("practice").notNull().default(""),
    estimateMinutes: integer("estimate_minutes"),
    position: integer("position").notNull(),
    status: nodeStatusEnum("status").notNull().default("belum_mulai"),
    /** Asal status saat ini: hasil uji (otomatis) atau diubah pelajar (manual). */
    statusSource: statusSourceEnum("status_source").notNull().default("otomatis"),
    /** Jadwal mengulang (SPEC §10): jarak review berikutnya (hari) dan kapan jatuh tempo. */
    reviewIntervalDays: integer("review_interval_days"),
    reviewDueAt: timestamp("review_due_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("nodes_phase_idx").on(t.phaseId, t.position),
    index("nodes_review_due_idx").on(t.status, t.reviewDueAt),
    uniqueIndex("nodes_roadmap_key_idx").on(t.roadmapId, t.key),
  ],
);

export const nodePrerequisites = pgTable(
  "node_prerequisites",
  {
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    prerequisiteId: uuid("prerequisite_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.nodeId, t.prerequisiteId] }),
    index("node_prereq_prereq_idx").on(t.prerequisiteId),
    check("node_prereq_not_self", sql`${t.nodeId} <> ${t.prerequisiteId}`),
  ],
);

/** Capaian belajar (2–5 per node). */
export const outcomes = pgTable(
  "outcomes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    statement: text("statement").notNull(),
    bloom: bloomLevelEnum("bloom").notNull(),
    /** Apa yang harus ada di jawaban yang benar. */
    passCriteria: text("pass_criteria").notNull(),
    position: integer("position").notNull(),
    status: outcomeStatusEnum("status").notNull().default("belum"),
    ...timestamps,
  },
  (t) => [index("outcomes_node_idx").on(t.nodeId, t.position)],
);

/** Riwayat perubahan status node (otomatis dari uji, atau manual dengan alasan). */
export const nodeStatusChanges = pgTable(
  "node_status_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    fromStatus: nodeStatusEnum("from_status").notNull(),
    toStatus: nodeStatusEnum("to_status").notNull(),
    source: statusSourceEnum("source").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("node_status_changes_node_idx").on(t.nodeId, t.createdAt),
    check("node_status_changes_manual_reason", sql`${t.source} <> 'manual' OR coalesce(length(trim(${t.reason})), 0) > 0`),
  ],
);

/**
 * Sesi chat. tutor = belajar di satu node (SPEC §5; satu node boleh punya banyak sesi);
 * perancang = wawancara pembuat roadmap (SPEC §4), tanpa node.
 */
export const chatSessions = pgTable(
  "chat_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: chatKindEnum("kind").notNull().default("tutor"),
    nodeId: uuid("node_id").references(() => nodes.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Sesi baru"),
    /** Ringkasan pesan lama untuk AI (chat panjang); pesan sampai summaryUntil sudah tercakup. */
    summary: text("summary"),
    summaryUntil: timestamp("summary_until", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("chat_sessions_node_idx").on(t.nodeId, t.updatedAt),
    index("chat_sessions_updated_idx").on(t.updatedAt),
    check("chat_sessions_kind_node_check", sql`(${t.kind} = 'tutor') = (${t.nodeId} IS NOT NULL)`),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => chatSessions.id, { onDelete: "cascade" }),
    role: messageRoleEnum("role").notNull(),
    content: text("content").notNull(),
    aiProvider: text("ai_provider"),
    aiModel: text("ai_model"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_session_idx").on(t.sessionId, t.createdAt)],
);

/** Gambar yang dilampirkan ke pesan user. */
export const messageAttachments = pgTable(
  "message_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    mediaType: text("media_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("message_attachments_message_idx").on(t.messageId)],
);

/** Pemakaian token per panggilan AI, dicatat sejak tahap 2 untuk halaman Pemakaian (SPEC §11, §13). */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Untuk apa AI dipanggil, mis. "tutor". */
    purpose: text("purpose").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    sessionId: uuid("session_id").references(() => chatSessions.id, { onDelete: "set null" }),
    nodeId: uuid("node_id").references(() => nodes.id, { onDelete: "set null" }),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    /** Biaya yang dilaporkan provider (claude-cli). Untuk Claude API dihitung dari tarif di halaman Pemakaian. */
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }),
    /** done | stopped | error */
    outcome: text("outcome").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_usage_created_idx").on(t.createdAt)],
);

/** Satu percobaan uji akhir sebuah node (SPEC §6). */
export const testAttempts = pgTable(
  "test_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    /** Sesi chat tempat uji dimulai (bila ada). */
    sessionId: uuid("session_id").references(() => chatSessions.id, { onDelete: "set null" }),
    state: testStateEnum("state").notNull().default("berlangsung"),
    /** Ringkasan hasil dari penilai. */
    summary: text("summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("test_attempts_node_idx").on(t.nodeId, t.createdAt)],
);

/** Soal uji akhir untuk satu capaian, beserta jawaban dan penilaiannya (bukti). */
export const testItems = pgTable(
  "test_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => testAttempts.id, { onDelete: "cascade" }),
    outcomeId: uuid("outcome_id")
      .notNull()
      .references(() => outcomes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    question: text("question").notNull(),
    answer: text("answer"),
    /** Waktu pelajar meminta petunjuk (dicatat walau AI gagal memberi petunjuk). */
    hintRequestedAt: timestamp("hint_requested_at", { withTimezone: true }),
    /** Petunjuk yang diterima. Bila terisi, capaian ini tidak lulus pada percobaan ini. */
    hint: text("hint"),
    /** Keputusan aplikasi (null = belum dinilai). */
    passed: boolean("passed"),
    feedback: text("feedback"),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
  },
  (t) => [index("test_items_attempt_idx").on(t.attemptId, t.position), index("test_items_outcome_idx").on(t.outcomeId)],
);

/**
 * Catatan node per bagian (SPEC §8): satu bagian per capaian (outcomeId) dan satu bagian "Umum" (outcomeId null).
 * Bagian yang sudah diedit pelajar tidak ditimpa AI; tambahan AI masuk ke aiAdditions.
 */
export const noteSections = pgTable(
  "note_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    outcomeId: uuid("outcome_id").references(() => outcomes.id, { onDelete: "cascade" }),
    content: text("content").notNull().default(""),
    aiAdditions: text("ai_additions"),
    editedByUser: boolean("edited_by_user").notNull().default(false),
    ...timestamps,
  },
  (t) => [unique("note_sections_node_outcome_uq").on(t.nodeId, t.outcomeId).nullsNotDistinct()],
);

/**
 * Catatan node (SPEC §8): satu catatan per teks jawaban tutor yang diblok pelajar, dirapikan AI.
 * noteSections di atas adalah format lama; isinya disalin ke sini oleh migrasi 0006 dan tabelnya
 * dihapus di rilis berikutnya.
 */
export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    // Capaian/sesi/pesan yang dihapus tidak menghapus catatannya.
    outcomeId: uuid("outcome_id").references(() => outcomes.id, { onDelete: "set null" }),
    sessionId: uuid("session_id").references(() => chatSessions.id, { onDelete: "set null" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    /** Teks asli yang diblok pelajar (kosong untuk catatan lama). */
    excerpt: text("excerpt").notNull().default(""),
    title: text("title").notNull(),
    content: text("content").notNull(),
    ...timestamps,
  },
  (t) => [index("notes_node_idx").on(t.nodeId, t.createdAt)],
);

/** Pertanyaan review singkat untuk node yang perlu diulang (SPEC §10). */
export const reviewItems = pgTable(
  "review_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    outcomeId: uuid("outcome_id")
      .notNull()
      .references(() => outcomes.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    answer: text("answer"),
    passed: boolean("passed"),
    feedback: text("feedback"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
  },
  (t) => [index("review_items_node_idx").on(t.nodeId, t.createdAt)],
);

/** Kesalahan yang pernah dibuat pelajar (SPEC §8–9). */
export const mistakes = pgTable(
  "mistakes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    outcomeId: uuid("outcome_id").references(() => outcomes.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    correction: text("correction").notNull(),
    status: mistakeStatusEnum("status").notNull().default("aktif"),
    source: mistakeSourceEnum("source").notNull(),
    sessionId: uuid("session_id").references(() => chatSessions.id, { onDelete: "set null" }),
    testItemId: uuid("test_item_id").references(() => testItems.id, { onDelete: "set null" }),
    reviewItemId: uuid("review_item_id").references(() => reviewItems.id, { onDelete: "set null" }),
    /** Bukti kesalahan teratasi (dijawab benar tanpa petunjuk). */
    resolvedEvidence: text("resolved_evidence"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mistakes_node_idx").on(t.nodeId, t.status),
    check("mistakes_resolved_check", sql`${t.status} <> 'teratasi' OR ${t.resolvedAt} IS NOT NULL`),
  ],
);

/**
 * Draf roadmap dari pembuat roadmap AI (SPEC §4), terikat ke satu sesi perancang.
 * outline = kerangka (fase, node, prasyarat); file = roadmap lengkap dalam format impor (RoadmapFile).
 * Tahap diturunkan: tanpa outline = wawancara; outline tanpa file = kerangka; file = tinjau; roadmapId = aktif.
 */
export const roadmapDrafts = pgTable("roadmap_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .unique()
    .references(() => chatSessions.id, { onDelete: "cascade" }),
  outline: jsonb("outline").$type<unknown>(),
  file: jsonb("file").$type<unknown>(),
  roadmapId: uuid("roadmap_id").references(() => roadmaps.id, { onDelete: "set null" }),
  ...timestamps,
});

export const roadmapsRelations = relations(roadmaps, ({ many }) => ({
  phases: many(phases),
  nodes: many(nodes),
}));

export const phasesRelations = relations(phases, ({ one, many }) => ({
  roadmap: one(roadmaps, { fields: [phases.roadmapId], references: [roadmaps.id] }),
  nodes: many(nodes),
}));

export const nodesRelations = relations(nodes, ({ one, many }) => ({
  roadmap: one(roadmaps, { fields: [nodes.roadmapId], references: [roadmaps.id] }),
  phase: one(phases, { fields: [nodes.phaseId], references: [phases.id] }),
  outcomes: many(outcomes),
  statusChanges: many(nodeStatusChanges),
  sessions: many(chatSessions),
  testAttempts: many(testAttempts),
  noteSections: many(noteSections),
  notes: many(notes),
  mistakes: many(mistakes),
}));

export const testAttemptsRelations = relations(testAttempts, ({ one, many }) => ({
  node: one(nodes, { fields: [testAttempts.nodeId], references: [nodes.id] }),
  items: many(testItems),
}));

export const testItemsRelations = relations(testItems, ({ one }) => ({
  attempt: one(testAttempts, { fields: [testItems.attemptId], references: [testAttempts.id] }),
  outcome: one(outcomes, { fields: [testItems.outcomeId], references: [outcomes.id] }),
}));

export const noteSectionsRelations = relations(noteSections, ({ one }) => ({
  node: one(nodes, { fields: [noteSections.nodeId], references: [nodes.id] }),
  outcome: one(outcomes, { fields: [noteSections.outcomeId], references: [outcomes.id] }),
}));

export const notesRelations = relations(notes, ({ one }) => ({
  node: one(nodes, { fields: [notes.nodeId], references: [nodes.id] }),
  outcome: one(outcomes, { fields: [notes.outcomeId], references: [outcomes.id] }),
}));

export const mistakesRelations = relations(mistakes, ({ one }) => ({
  node: one(nodes, { fields: [mistakes.nodeId], references: [nodes.id] }),
  outcome: one(outcomes, { fields: [mistakes.outcomeId], references: [outcomes.id] }),
}));

export const chatSessionsRelations = relations(chatSessions, ({ one, many }) => ({
  node: one(nodes, { fields: [chatSessions.nodeId], references: [nodes.id] }),
  messages: many(messages),
  draft: one(roadmapDrafts, { fields: [chatSessions.id], references: [roadmapDrafts.sessionId] }),
}));

export const roadmapDraftsRelations = relations(roadmapDrafts, ({ one }) => ({
  session: one(chatSessions, { fields: [roadmapDrafts.sessionId], references: [chatSessions.id] }),
}));

export const messagesRelations = relations(messages, ({ one, many }) => ({
  session: one(chatSessions, { fields: [messages.sessionId], references: [chatSessions.id] }),
  attachments: many(messageAttachments),
}));

export const messageAttachmentsRelations = relations(messageAttachments, ({ one }) => ({
  message: one(messages, { fields: [messageAttachments.messageId], references: [messages.id] }),
}));

export const outcomesRelations = relations(outcomes, ({ one }) => ({
  node: one(nodes, { fields: [outcomes.nodeId], references: [nodes.id] }),
}));

export const reviewItemsRelations = relations(reviewItems, ({ one }) => ({
  node: one(nodes, { fields: [reviewItems.nodeId], references: [nodes.id] }),
  outcome: one(outcomes, { fields: [reviewItems.outcomeId], references: [outcomes.id] }),
}));

export const nodeStatusChangesRelations = relations(nodeStatusChanges, ({ one }) => ({
  node: one(nodes, { fields: [nodeStatusChanges.nodeId], references: [nodes.id] }),
}));

export type Roadmap = typeof roadmaps.$inferSelect;
export type Phase = typeof phases.$inferSelect;
export type Node = typeof nodes.$inferSelect;
export type Outcome = typeof outcomes.$inferSelect;
export type NodeStatusChange = typeof nodeStatusChanges.$inferSelect;
export type ChatSession = typeof chatSessions.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type MessageAttachment = typeof messageAttachments.$inferSelect;
export type TestAttempt = typeof testAttempts.$inferSelect;
export type TestItem = typeof testItems.$inferSelect;
export type NoteSection = typeof noteSections.$inferSelect;
export type Note = typeof notes.$inferSelect;
export type Mistake = typeof mistakes.$inferSelect;
export type RoadmapDraft = typeof roadmapDrafts.$inferSelect;
export type ReviewItem = typeof reviewItems.$inferSelect;
