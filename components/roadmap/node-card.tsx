import { AlertTriangle, Clock, Lock } from "lucide-react";
import Link from "next/link";

import { formatEstimate } from "@/lib/roadmap/display";
import { cn } from "@/lib/utils";
import type { NodeView } from "@/server/queries/roadmaps";

import { LockedBadge, STATUS_STYLES, StatusBadge } from "./status";

export function NodeCard({ node }: { node: NodeView }) {
  const { locked, unmetPrereqs, reviewPrereqs } = node.access;
  const estimate = formatEstimate(node.estimateMinutes);
  const warn = !locked && (unmetPrereqs.length > 0 || reviewPrereqs.length > 0);

  return (
    <Link
      href={`/node/${node.id}`}
      className={cn(
        "group relative flex flex-col gap-2 overflow-hidden rounded-xl border bg-card py-3 pr-3 pl-4 transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        locked && "bg-muted/30",
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-1", locked ? "bg-zinc-300 dark:bg-zinc-700" : STATUS_STYLES[node.status].accent)} />
      <div className="flex items-start justify-between gap-2">
        <span className={cn("font-medium leading-snug", locked && "text-muted-foreground")}>
          {locked ? <Lock className="mr-1.5 inline size-3.5 align-[-2px]" aria-label="Terkunci" /> : null}
          {node.title}
        </span>
        {warn ? (
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-label={unmetPrereqs.length ? "Prasyarat belum dikuasai" : "Prasyarat perlu diulang"}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
        {locked ? <LockedBadge /> : <StatusBadge status={node.status} />}
        <span className="tabular-nums">
          {node.outcomeProgress.done}/{node.outcomeProgress.total} capaian lulus
        </span>
        {estimate ? (
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" aria-hidden />
            {estimate}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
