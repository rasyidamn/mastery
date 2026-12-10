"use client";

import { Target } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { BLOOM_LABELS, OUTCOME_STATUS_LABELS, type BloomLevel, type OutcomeStatus } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";

export type OutcomeItem = {
  id: string;
  statement: string;
  bloom: BloomLevel;
  passCriteria: string;
  status: OutcomeStatus;
};

/** Daftar capaian node, dibuka dari header sesi (supaya chat tetap lebar di HP). */
export function OutcomesSheet({ nodeTitle, outcomes }: { nodeTitle: string; outcomes: OutcomeItem[] }) {
  const done = outcomes.filter((o) => o.status === "lulus").length;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <Target />
          Capaian
          <span className="text-muted-foreground tabular-nums">
            {done}/{outcomes.length}
          </span>
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Capaian belajar</SheetTitle>
          <SheetDescription>{nodeTitle}</SheetDescription>
        </SheetHeader>
        <ol className="space-y-3 px-4 pb-6">
          {outcomes.map((o, i) => (
            <li key={o.id} className="space-y-2 rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium leading-snug">
                  <span className="text-muted-foreground">{i + 1}. </span>
                  {o.statement}
                </p>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                    o.status === "lulus"
                      ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
                      : "bg-muted text-muted-foreground ring-border",
                  )}
                >
                  {OUTCOME_STATUS_LABELS[o.status]}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">Bloom: {BLOOM_LABELS[o.bloom]}</p>
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Kriteria lulus: </span>
                {o.passCriteria}
              </p>
            </li>
          ))}
        </ol>
        <p className="px-4 pb-6 text-xs text-muted-foreground">
          Status capaian hanya berubah lewat uji akhir resmi (tahap 3), bukan dari obrolan.
        </p>
      </SheetContent>
    </Sheet>
  );
}
