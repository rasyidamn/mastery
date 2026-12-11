import "server-only";

import { gte, sql } from "drizzle-orm";
import { connection } from "next/server";

import { estimateCost } from "@/lib/ai/pricing";
import { db, schema } from "@/server/db";

const { aiUsage } = schema;
const TZ = "Asia/Jakarta";

export type UsageBucket = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Perkiraan biaya (USD). */
  cost: number;
  /** Panggilan yang biayanya tidak bisa diperkirakan (model tak dikenal). */
  unpriced: number;
};

const empty = (): UsageBucket => ({ calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, cost: 0, unpriced: 0 });

export const PURPOSE_LABELS: Record<string, string> = {
  tutor: "Chat tutor",
  catatan: "Catatan dari blok",
  ringkasan: "Ringkasan chat panjang",
  review_soal: "Review: susun pertanyaan",
  review_nilai: "Review: penilaian",
  uji_soal: "Uji akhir: susun soal",
  uji_petunjuk: "Uji akhir: petunjuk",
  uji_nilai: "Uji akhir: penilaian",
  perancang: "Pembuat roadmap: wawancara",
  perancang_kerangka: "Pembuat roadmap: kerangka",
  perancang_rincian: "Pembuat roadmap: perincian",
};

export type UsageSummary = {
  /** 30 hari terakhir, termasuk hari tanpa pemakaian (YYYY-MM-DD, zona Asia/Jakarta). */
  daily: (UsageBucket & { day: string })[];
  /** 12 bulan terakhir yang ada pemakaiannya, terbaru dulu (YYYY-MM). */
  monthly: (UsageBucket & { month: string })[];
  /** Bulan ini per kegunaan, terbesar dulu. */
  byPurpose: (UsageBucket & { purpose: string })[];
  /** Bulan ini per provider & model. */
  byModel: (UsageBucket & { provider: string; model: string; reported: boolean })[];
  thisMonth: UsageBucket;
  today: UsageBucket;
};

function add(b: UsageBucket, r: Row, cost: number | null) {
  b.calls += r.calls;
  b.inputTokens += r.inputTokens;
  b.outputTokens += r.outputTokens;
  b.cacheReadTokens += r.cacheReadTokens;
  b.cacheWriteTokens += r.cacheWriteTokens;
  if (cost === null) b.unpriced += r.calls;
  else b.cost += cost;
}

type Row = {
  day: string;
  purpose: string;
  provider: string;
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reportedCost: number | null;
  reportedCalls: number;
};

/** Ringkasan pemakaian AI (SPEC §11 Pemakaian). Biaya = biaya yang dilaporkan provider, atau perkiraan dari tarif. */
export async function getUsageSummary(): Promise<UsageSummary> {
  await connection();
  const since = new Date(Date.now() - 400 * 24 * 3600 * 1000);
  const dayExpr = sql<string>`to_char(${aiUsage.createdAt} at time zone ${sql.raw(`'${TZ}'`)}, 'YYYY-MM-DD')`;
  const rows: Row[] = await db
    .select({
      day: dayExpr,
      purpose: aiUsage.purpose,
      provider: aiUsage.provider,
      model: aiUsage.model,
      calls: sql<number>`count(*)::int`,
      inputTokens: sql<number>`sum(${aiUsage.inputTokens})::int`,
      outputTokens: sql<number>`sum(${aiUsage.outputTokens})::int`,
      cacheReadTokens: sql<number>`sum(${aiUsage.cacheReadTokens})::int`,
      cacheWriteTokens: sql<number>`sum(${aiUsage.cacheWriteTokens})::int`,
      reportedCost: sql<number | null>`sum(${aiUsage.costUsd})::float8`,
      reportedCalls: sql<number>`count(${aiUsage.costUsd})::int`,
    })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .groupBy(dayExpr, aiUsage.purpose, aiUsage.provider, aiUsage.model);

  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  const monthStr = todayStr.slice(0, 7);

  const days = new Map<string, UsageBucket>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(`${todayStr}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    days.set(d.toISOString().slice(0, 10), empty());
  }
  const months = new Map<string, UsageBucket>();
  const purposes = new Map<string, UsageBucket>();
  const models = new Map<string, UsageBucket & { provider: string; model: string; reported: boolean }>();
  const thisMonth = empty();
  const today = empty();

  for (const r of rows) {
    // Biaya yang dilaporkan provider (claude-cli) diutamakan; sisanya diperkirakan dari tarif model.
    const unreported = r.calls - r.reportedCalls;
    let cost: number | null = r.reportedCost ?? 0;
    if (unreported > 0) {
      const est = estimateCost(r.model, r);
      cost = est === null ? (r.reportedCalls ? cost : null) : r.reportedCalls ? cost + est : est;
    }
    const day = days.get(r.day);
    if (day) add(day, r, cost);
    const month = r.day.slice(0, 7);
    if (!months.has(month)) months.set(month, empty());
    add(months.get(month)!, r, cost);
    if (r.day === todayStr) add(today, r, cost);
    if (month === monthStr) {
      add(thisMonth, r, cost);
      if (!purposes.has(r.purpose)) purposes.set(r.purpose, empty());
      add(purposes.get(r.purpose)!, r, cost);
      const key = `${r.provider}|${r.model}`;
      if (!models.has(key)) models.set(key, { ...empty(), provider: r.provider, model: r.model, reported: r.reportedCalls > 0 });
      add(models.get(key)!, r, cost);
    }
  }

  return {
    daily: [...days].map(([day, b]) => ({ day, ...b })),
    monthly: [...months]
      .map(([month, b]) => ({ month, ...b }))
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 12),
    byPurpose: [...purposes].map(([purpose, b]) => ({ purpose, ...b })).sort((a, b) => b.cost - a.cost || b.calls - a.calls),
    byModel: [...models.values()].sort((a, b) => b.cost - a.cost),
    thisMonth,
    today,
  };
}
