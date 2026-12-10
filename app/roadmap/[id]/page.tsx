import { Pencil, Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ExportButton } from "@/components/roadmap/export-button";
import { ModeToggle } from "@/components/roadmap/mode-toggle";
import { NodeCard } from "@/components/roadmap/node-card";
import { ProgressBar } from "@/components/roadmap/progress-bar";
import { STATUS_STYLES } from "@/components/roadmap/status";
import { Button } from "@/components/ui/button";
import { NODE_STATUSES, NODE_STATUS_LABELS } from "@/lib/roadmap/constants";
import { nodeProgress } from "@/lib/roadmap/progress";
import { cn } from "@/lib/utils";
import { getRoadmap } from "@/server/queries/roadmaps";

export async function generateMetadata({ params }: PageProps<"/roadmap/[id]">): Promise<Metadata> {
  const { id } = await params;
  const roadmap = await getRoadmap(id);
  return { title: roadmap?.title ?? "Roadmap tidak ditemukan" };
}

export default async function RoadmapPage({ params }: PageProps<"/roadmap/[id]">) {
  const { id } = await params;
  const roadmap = await getRoadmap(id);
  if (!roadmap) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">{roadmap.title}</h1>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ModeToggle roadmapId={roadmap.id} mode={roadmap.mode} />
            <ExportButton roadmapId={roadmap.id} />
            <Button asChild variant="outline" size="sm">
              <Link href={`/roadmap/${roadmap.id}/edit`}>
                <Pencil />
                Edit
              </Link>
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{roadmap.goal}</p>
        {roadmap.finalOutcomes.length ? (
          <details className="rounded-xl border bg-muted/30 px-4 py-3 text-sm">
            <summary className="flex cursor-pointer items-center gap-2 font-medium">
              <Target className="size-4" />
              Capaian akhir ({roadmap.finalOutcomes.length})
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-6 text-muted-foreground">
              {roadmap.finalOutcomes.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </details>
        ) : null}
        <ProgressBar progress={roadmap.progress} label="Node dikuasai" />
        <Legend />
      </header>

      {roadmap.phases.map((phase, i) => {
        const progress = nodeProgress(phase.nodes);
        return (
          <section key={phase.id} className="space-y-3" aria-labelledby={`fase-${phase.id}`}>
            <div className="flex items-baseline justify-between gap-3">
              <div className="space-y-0.5">
                <h2 id={`fase-${phase.id}`} className="font-semibold">
                  <span className="text-muted-foreground">Fase {i + 1} · </span>
                  {phase.title}
                </h2>
                {phase.description ? <p className="text-sm text-muted-foreground">{phase.description}</p> : null}
              </div>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {progress.done}/{progress.total} dikuasai
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {phase.nodes.map((node) => (
                <NodeCard key={node.id} node={node} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Keterangan warna">
      {NODE_STATUSES.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-full", STATUS_STYLES[s].accent)} />
          {NODE_STATUS_LABELS[s]}
        </li>
      ))}
    </ul>
  );
}
