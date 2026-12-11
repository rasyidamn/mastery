import { ChevronLeft, Highlighter } from "lucide-react";
import Link from "next/link";

import { OutcomesSheet, type OutcomeItem } from "@/components/chat/outcomes-sheet";
import { StatusBadge } from "@/components/roadmap/status";
import type { NodeStatus } from "@/lib/roadmap/constants";

/** Header halaman sesi belajar: kembali ke node, judul, status node, dan panel capaian. */
export function SessionHeader({
  node,
  title,
  outcomes,
  sessionId,
  hasReply = false,
}: {
  /** Sesi tersimpan; petunjuk catatan hanya tampil bila tutor sudah menjawab. */
  sessionId?: string;
  hasReply?: boolean;
  node: { id: string; title: string; status: NodeStatus };
  title: string;
  outcomes: OutcomeItem[];
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href={`/node/${node.id}`}
          className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={`Kembali ke ${node.title}`}
        >
          <ChevronLeft className="size-4" />
        </Link>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{node.title}</p>
          <h1 className="truncate text-sm font-medium sm:text-base" title={title}>
            {title}
          </h1>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden sm:inline-flex">
          <StatusBadge status={node.status} />
        </span>
        {sessionId && hasReply ? (
          <span className="hidden items-center gap-1 text-xs text-muted-foreground lg:inline-flex">
            <Highlighter className="size-3.5" />
            Blok jawaban tutor untuk menyimpannya sebagai catatan
          </span>
        ) : null}
        <OutcomesSheet nodeTitle={node.title} outcomes={outcomes} />
      </div>
    </div>
  );
}
