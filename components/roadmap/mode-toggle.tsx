"use client";

import { ListOrdered, Shuffle } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { MODE_LABELS, type RoadmapMode } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";
import { setRoadmapMode } from "@/server/actions/roadmaps";

const OPTIONS: { mode: RoadmapMode; icon: typeof Shuffle; hint: string }[] = [
  { mode: "berurutan", icon: ListOrdered, hint: "Node terkunci sampai semua prasyaratnya dikuasai" },
  { mode: "bebas", icon: Shuffle, hint: "Semua node terbuka; ada peringatan bila prasyarat belum dikuasai" },
];

export function ModeToggle({ roadmapId, mode }: { roadmapId: string; mode: RoadmapMode }) {
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useOptimistic(mode);

  const choose = (next: RoadmapMode) => {
    if (next === current) return;
    startTransition(async () => {
      setCurrent(next);
      const res = await setRoadmapMode(roadmapId, next);
      if (!res.ok) toast.error(res.error);
      else toast.success(`Mode ${MODE_LABELS[next].toLowerCase()} aktif.`);
    });
  };

  return (
    <div role="radiogroup" aria-label="Mode roadmap" className="inline-flex rounded-lg border bg-muted/40 p-0.5" aria-busy={pending}>
      {OPTIONS.map((o) => {
        const active = current === o.mode;
        return (
          <button
            key={o.mode}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.hint}
            disabled={pending}
            onClick={() => choose(o.mode)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-wait",
              active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <o.icon className="size-3.5" />
            {MODE_LABELS[o.mode]}
          </button>
        );
      })}
    </div>
  );
}
