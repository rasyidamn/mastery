import type { Metadata } from "next";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { DailyChart } from "@/components/usage/daily-chart";
import { getAITaskModels } from "@/lib/ai";
import { AI_TASK_LABELS, PROVIDER_LABELS, taskModelEnv, type ProviderName } from "@/lib/ai/config";
import { formatTokens, formatUsd } from "@/lib/ai/pricing";
import { getUsageSummary, PURPOSE_LABELS, type UsageBucket } from "@/server/queries/usage";

export const metadata: Metadata = { title: "Pemakaian" };

const monthLabel = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
const tokens = (b: UsageBucket) => b.inputTokens + b.outputTokens + b.cacheReadTokens + b.cacheWriteTokens;

/** Pemakaian AI (SPEC §11): perkiraan biaya per hari/bulan, per kegunaan dan model. */
export default async function UsagePage() {
  const s = await getUsageSummary();
  const hasData = s.monthly.length > 0;
  const taskModels = getAITaskModels();

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        title="Pemakaian AI"
        description="Perkiraan biaya dari jumlah token × tarif model. Untuk Claude Code CLI dipakai biaya yang dilaporkan CLI (setara tarif API; langganan tidak ditagih per token)."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Bulan ini" value={formatUsd(s.thisMonth.cost)} detail={`${s.thisMonth.calls} panggilan AI`} />
        <Stat label="Hari ini" value={formatUsd(s.today.cost)} detail={`${s.today.calls} panggilan AI`} />
        <Stat
          label="Token bulan ini"
          value={formatTokens(tokens(s.thisMonth))}
          detail={`${formatTokens(s.thisMonth.cacheReadTokens)} dibaca dari cache`}
        />
      </div>

      {taskModels && (
        <Table
          title="Model per pekerjaan"
          head={["Pekerjaan", "Model", "Effort"]}
          rows={taskModels.map((t) => [
            <span key="t">
              <span className="block">{AI_TASK_LABELS[t.task]}</span>
              <span className="block font-mono text-xs text-muted-foreground">{taskModelEnv(t.task)}</span>
            </span>,
            <span key="m" className="font-mono text-xs">{t.model}</span>,
            t.effort ?? "–",
          ])}
        />
      )}

      {!hasData ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Belum ada pemakaian AI tercatat. Pemakaian dicatat sejak chat tutor pertama.
        </p>
      ) : (
        <>
          <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">Perkiraan biaya per hari · 30 hari terakhir</h2>
            <DailyChart
              points={s.daily.map((d) => ({ day: d.day, cost: d.cost, calls: d.calls, tokens: tokens(d) }))}
            />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Table
              title="Bulan ini per kegunaan"
              head={["Kegunaan", "Panggilan", "Token", "Biaya"]}
              rows={s.byPurpose.map((p) => [PURPOSE_LABELS[p.purpose] ?? p.purpose, p.calls, formatTokens(tokens(p)), costCell(p)])}
            />
            <Table
              title="Bulan ini per model"
              head={["Model", "Panggilan", "Token", "Biaya"]}
              rows={s.byModel.map((m) => [
                <span key="m">
                  <span className="block font-mono text-xs">{m.model}</span>
                  <span className="block text-xs text-muted-foreground">
                    {PROVIDER_LABELS[m.provider as ProviderName] ?? m.provider}
                    {m.reported ? " · biaya dari CLI" : ""}
                  </span>
                </span>,
                m.calls,
                formatTokens(tokens(m)),
                costCell(m),
              ])}
            />
          </div>

          <Table
            title="Per bulan"
            head={["Bulan", "Panggilan", "Input", "Output", "Cache baca/tulis", "Biaya"]}
            rows={s.monthly.map((m) => [
              monthLabel.format(new Date(`${m.month}-01T00:00:00Z`)),
              m.calls,
              formatTokens(m.inputTokens),
              formatTokens(m.outputTokens),
              `${formatTokens(m.cacheReadTokens)} / ${formatTokens(m.cacheWriteTokens)}`,
              costCell(m),
            ])}
          />
        </>
      )}
    </div>
  );
}

function costCell(b: UsageBucket) {
  return b.unpriced ? `${formatUsd(b.cost)} + ${b.unpriced} tanpa tarif` : formatUsd(b.cost);
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              {head.map((h, i) => (
                <th key={h} className={i === 0 ? "px-3 py-2 text-left font-medium" : "px-3 py-2 text-right font-medium"}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((c, ci) => (
                  <td key={ci} className={ci === 0 ? "px-3 py-2" : "px-3 py-2 text-right tabular-nums"}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
