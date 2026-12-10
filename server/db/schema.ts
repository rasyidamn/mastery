import { relations, sql } from "drizzle-orm";
import {
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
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
    ...timestamps,
  },
  (t) => [
    index("nodes_phase_idx").on(t.phaseId, t.position),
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

/** Sesi chat belajar. Satu node boleh punya banyak sesi (SPEC §5). */
export const chatSessions = pgTable(
  "chat_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Sesi baru"),
    ...timestamps,
  },
  (t) => [index("chat_sessions_node_idx").on(t.nodeId, t.updatedAt), index("chat_sessions_updated_idx").on(t.updatedAt)],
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
}));

export const chatSessionsRelations = relations(chatSessions, ({ one, many }) => ({
  node: one(nodes, { fields: [chatSessions.nodeId], references: [nodes.id] }),
  messages: many(messages),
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
