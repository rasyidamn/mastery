export const ROADMAP_MODES = ["berurutan", "bebas"] as const;
export type RoadmapMode = (typeof ROADMAP_MODES)[number];

export const ROADMAP_STATES = ["draf", "aktif", "arsip"] as const;
export type RoadmapState = (typeof ROADMAP_STATES)[number];

export const NODE_STATUSES = ["belum_mulai", "sedang_dipelajari", "dikuasai", "perlu_diulang"] as const;
export type NodeStatus = (typeof NODE_STATUSES)[number];

export const OUTCOME_STATUSES = ["belum", "lulus"] as const;
export type OutcomeStatus = (typeof OUTCOME_STATUSES)[number];

export const STATUS_SOURCES = ["otomatis", "manual"] as const;
export type StatusSource = (typeof STATUS_SOURCES)[number];

/** Taksonomi Bloom revisi, dari yang paling rendah. */
export const BLOOM_LEVELS = ["mengingat", "memahami", "menerapkan", "menganalisis", "mengevaluasi", "mencipta"] as const;
export type BloomLevel = (typeof BLOOM_LEVELS)[number];

export const MODE_LABELS: Record<RoadmapMode, string> = {
  berurutan: "Berurutan",
  bebas: "Bebas",
};

export const NODE_STATUS_LABELS: Record<NodeStatus, string> = {
  belum_mulai: "Belum mulai",
  sedang_dipelajari: "Sedang dipelajari",
  dikuasai: "Dikuasai",
  perlu_diulang: "Perlu diulang",
};

export const OUTCOME_STATUS_LABELS: Record<OutcomeStatus, string> = {
  belum: "Belum",
  lulus: "Lulus",
};

export const BLOOM_LABELS: Record<BloomLevel, string> = {
  mengingat: "Mengingat",
  memahami: "Memahami",
  menerapkan: "Menerapkan",
  menganalisis: "Menganalisis",
  mengevaluasi: "Mengevaluasi",
  mencipta: "Mencipta",
};

/** Prasyarat dianggap terpenuhi bila statusnya salah satu dari ini (SPEC §3.2). */
export const PREREQ_SATISFIED: readonly NodeStatus[] = ["dikuasai", "perlu_diulang"];

/** Batas jumlah capaian per node (SPEC §3.1). */
export const MIN_OUTCOMES = 2;
export const MAX_OUTCOMES = 5;

/** Kata kerja yang tidak terukur; tidak boleh mengawali pernyataan capaian (SPEC §2). */
export const VAGUE_VERBS = ["memahami", "mengetahui", "mengerti", "mengenal"] as const;

/** Uji akhir (SPEC §6). */
export const TEST_STATES = ["berlangsung", "selesai", "dibatalkan"] as const;
export type TestState = (typeof TEST_STATES)[number];

/** Kesalahan yang pernah dibuat (SPEC §8–9). */
export const MISTAKE_STATUSES = ["aktif", "teratasi"] as const;
export type MistakeStatus = (typeof MISTAKE_STATUSES)[number];
export const MISTAKE_SOURCES = ["sesi", "uji", "review"] as const;
export type MistakeSource = (typeof MISTAKE_SOURCES)[number];
