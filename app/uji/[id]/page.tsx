import { AlertTriangle, CheckCircle2, ChevronLeft, ClipboardCheck, Lightbulb, MessageSquare, XCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Markdown } from "@/components/chat/markdown";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/roadmap/status";
import { TestForm } from "@/components/test/test-form";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { BLOOM_LABELS } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";
import { getTestAttempt } from "@/server/queries/learning";
import { getNodeRoadmapId, getRoadmap } from "@/server/queries/roadmaps";

export async function generateMetadata({ params }: PageProps<"/uji/[id]">): Promise<Metadata> {
  const { id } = await params;
  const attempt = await getTestAttempt(id);
  return { title: attempt ? `Uji akhir: ${attempt.node.title}` : "Uji tidak ditemukan" };
}

export default async function TestPage({ params }: PageProps<"/uji/[id]">) {
  const { id } = await params;
  const attempt = await getTestAttempt(id);
  if (!attempt) notFound();
  const roadmapId = await getNodeRoadmapId(attempt.node.id);
  const roadmap = roadmapId ? await getRoadmap(roadmapId) : null;
  const node = roadmap?.nodesById[attempt.node.id];
  if (!node) notFound();
  const numberOf = (outcomeId: string) => node.outcomes.findIndex((o) => o.id === outcomeId) + 1;

  const back = (
    <Link href={`/node/${node.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ChevronLeft className="size-4" />
      {node.title}
    </Link>
  );

  if (attempt.state === "berlangsung") {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {back}
        <PageHeader
          title="Uji akhir"
          description={`${node.title} · ${attempt.items.length} soal · dimulai ${formatDateTime(attempt.createdAt)}`}
        />
        <TestForm
          attemptId={attempt.id}
          nodeId={node.id}
          items={attempt.items.map((i) => ({
            id: i.id,
            outcomeNumber: numberOf(i.outcomeId),
            statement: i.outcome.statement,
            bloom: i.outcome.bloom,
            question: i.question,
            answer: i.answer ?? "",
            hint: i.hint,
          }))}
        />
      </div>
    );
  }

  const passed = attempt.items.filter((i) => i.passed).length;
  const failed = attempt.items.length - passed;
  const mistakesByItem = new Map<string, typeof attempt.mistakes>();
  for (const m of attempt.mistakes) {
    if (!m.testItemId) continue;
    mistakesByItem.set(m.testItemId, [...(mistakesByItem.get(m.testItemId) ?? []), m]);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {back}
      <PageHeader
        title={attempt.state === "dibatalkan" ? "Uji dibatalkan" : "Hasil uji akhir"}
        description={`${node.title} · ${formatDateTime(attempt.finishedAt ?? attempt.createdAt)}`}
      />

      {attempt.state === "selesai" ? (
        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-2xl font-semibold tabular-nums">
              {passed}/{attempt.items.length}
              <span className="ml-2 text-base font-normal text-muted-foreground">capaian lulus</span>
            </p>
            <span className="text-sm text-muted-foreground">Status node sekarang:</span>
            <StatusBadge status={node.status} />
          </div>
          {attempt.summary ? <p className="text-sm text-muted-foreground">{attempt.summary}</p> : null}
          <div className="flex flex-wrap gap-2 pt-1">
            {failed ? (
              <Button asChild>
                <Link href={`/node/${node.id}/uji${attempt.sessionId ? `?sesi=${attempt.sessionId}` : ""}`}>
                  <ClipboardCheck />
                  Uji ulang yang belum lulus
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={attempt.sessionId ? `/sesi/${attempt.sessionId}` : `/node/${node.id}/belajar`}>
                <MessageSquare />
                {attempt.sessionId ? "Kembali ke sesi belajar" : "Belajar lagi"}
              </Link>
            </Button>
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Uji ini dibatalkan; tidak ada status yang berubah.</p>
      )}

      <ol className="space-y-4">
        {attempt.items.map((item, idx) => {
          const found = mistakesByItem.get(item.id) ?? [];
          return (
            <li
              key={item.id}
              className={cn(
                "space-y-3 rounded-2xl border bg-card p-4 sm:p-5",
                item.passed === true && "border-emerald-500/40",
                item.passed === false && "border-red-500/30",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Soal {idx + 1}</span> · Capaian {numberOf(item.outcomeId)}:{" "}
                  {item.outcome.statement} · Bloom: {BLOOM_LABELS[item.outcome.bloom]}
                </p>
                {item.passed === true ? (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="size-4" /> Lulus
                  </span>
                ) : item.passed === false ? (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-red-700 dark:text-red-400">
                    <XCircle className="size-4" /> Tidak lulus
                  </span>
                ) : null}
              </div>
              <Markdown text={item.question} />
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Jawabanmu</p>
                <p className="rounded-xl bg-muted/50 p-3 text-sm whitespace-pre-wrap">
                  {item.answer?.trim() ? item.answer : <span className="text-muted-foreground italic">(tidak dijawab)</span>}
                </p>
              </div>
              {item.hint ? (
                <div className="flex gap-2 text-sm text-amber-700 dark:text-amber-400">
                  <Lightbulb className="mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="font-medium">Memakai petunjuk</p>
                    <Markdown text={item.hint} className="text-sm text-muted-foreground" />
                  </div>
                </div>
              ) : null}
              {item.feedback ? (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Umpan balik penilai</p>
                  <p className="text-sm">{item.feedback}</p>
                </div>
              ) : null}
              {found.length ? (
                <div className="space-y-1.5 rounded-xl border border-orange-500/30 bg-orange-500/5 p-3 text-sm">
                  <p className="flex items-center gap-1.5 font-medium text-orange-700 dark:text-orange-400">
                    <AlertTriangle className="size-4" /> Kesalahan dicatat
                  </p>
                  {found.map((m) => (
                    <p key={m.id}>
                      {m.description} <span className="text-muted-foreground">→ {m.correction}</span>
                    </p>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
