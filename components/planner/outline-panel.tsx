import { Check } from "lucide-react";

import { PlannerActions } from "@/components/planner/planner-actions";
import { formatEstimate } from "@/lib/roadmap/display";
import type { Outline } from "@/lib/roadmap/outline";
import { cn } from "@/lib/utils";
import type { PlannerStage } from "@/server/queries/planner";

const STEPS: { stage: PlannerStage; label: string }[] = [
  { stage: "wawancara", label: "Wawancara" },
  { stage: "kerangka", label: "Kerangka" },
  { stage: "tinjau", label: "Rinci & tinjau" },
  { stage: "aktif", label: "Aktif" },
];

/** Panel samping pembuat roadmap: langkah, tombol aksi, dan kerangka saat ini. */
export function OutlinePanel({
  sessionId,
  stage,
  outline,
  canOutline,
  roadmapId,
}: {
  sessionId: string;
  stage: PlannerStage;
  outline: Outline | null;
  canOutline: boolean;
  roadmapId: string | null;
}) {
  const current = STEPS.findIndex((s) => s.stage === stage);
  const titleOf = new Map(outline?.phases.flatMap((p) => p.nodes.map((n) => [n.key, n.title] as const)) ?? []);

  return (
    <div className="space-y-5 p-4">
      <ol className="flex items-center gap-1 text-xs" aria-label="Langkah">
        {STEPS.map((s, i) => (
          <li key={s.stage} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-[0.7rem] font-medium",
                i < current && "border-primary bg-primary text-primary-foreground",
                i === current && "border-primary text-primary",
                i > current && "text-muted-foreground",
              )}
              aria-current={i === current ? "step" : undefined}
            >
              {i < current ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn("truncate", i === current ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
          </li>
        ))}
      </ol>

      <PlannerActions sessionId={sessionId} stage={stage} canOutline={canOutline} roadmapId={roadmapId} />

      {outline ? (
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-semibold leading-snug">{outline.title}</h2>
            <p className="text-sm text-muted-foreground">{outline.goal}</p>
          </div>
          {outline.finalOutcomes.length ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Capaian akhir</p>
              <ul className="list-disc space-y-0.5 pl-4 text-sm">
                {outline.finalOutcomes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {outline.phases.map((p, pi) => (
            <section key={pi} className="space-y-2">
              <div>
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Fase {pi + 1}</p>
                <p className="text-sm font-medium">{p.title}</p>
              </div>
              <ol className="space-y-1.5">
                {p.nodes.map((n) => (
                  <li key={n.key} className="rounded-lg border bg-card px-3 py-2 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium leading-snug">{n.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatEstimate(n.estimateMinutes)}</span>
                    </div>
                    {n.summary ? <p className="mt-0.5 text-xs text-muted-foreground">{n.summary}</p> : null}
                    {n.prerequisites.length ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Prasyarat: {n.prerequisites.map((k) => titleOf.get(k) ?? k).join(", ")}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Kerangka roadmap muncul di sini setelah wawancara. Tidak harus menjawab semua pertanyaan; tekan{" "}
          <em>Susun kerangka</em> kapan saja.
        </p>
      )}
    </div>
  );
}
