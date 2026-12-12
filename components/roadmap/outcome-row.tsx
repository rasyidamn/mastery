import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

import { BloomBadge } from "@/components/shared/bloom-badge";
import { OUTCOME_STATUS_LABELS, type BloomLevel, type OutcomeStatus } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";

type OutcomeRowProps = {
  /** Nomor urut capaian (1-based). */
  index: number;
  statement: string;
  status: OutcomeStatus;
  bloom: BloomLevel;
  passCriteria: string;
  /** Bukti uji terakhir capaian (slot dari halaman). */
  children?: ReactNode;
};

/**
 * Satu capaian sebagai baris ringkas. Bloom, kriteria lulus, dan bukti uji hanya tampil
 * setelah baris dibuka — native `<details>`, tanpa JS.
 */
export function OutcomeRow({ index, statement, status, bloom, passCriteria, children }: OutcomeRowProps) {
  return (
    <li>
      <details className="group rounded-xl border bg-card">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{index}.</span>
          <span className="line-clamp-2 group-open:line-clamp-none min-w-0 flex-1 text-sm font-medium leading-snug">{statement}</span>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
              status === "lulus"
                ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
                : "bg-muted text-muted-foreground ring-border",
            )}
          >
            {OUTCOME_STATUS_LABELS[status]}
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="space-y-2 border-t px-3 py-3">
          <BloomBadge level={bloom} />
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Kriteria lulus: </span>
            {passCriteria}
          </p>
          {children}
        </div>
      </details>
    </li>
  );
}
