import { Lightbulb } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listEvidence } from "@/server/queries/overview";

export const metadata: Metadata = { title: "Riwayat uji" };

/** Riwayat bukti penilaian (SPEC §6): setiap uji akhir yang sudah dinilai, bisa dibuka untuk dicek ulang. */
export default async function EvidencePage() {
  const rows = await listEvidence();
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Riwayat uji akhir"
        description="Setiap penilaian disimpan sebagai bukti: soal, jawaban, petunjuk, dan umpan balik penilai."
      />
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Belum ada uji akhir yang dinilai.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {rows.map((r) => {
            const all = r.passed === r.total;
            return (
              <li key={r.id}>
                <Link href={`/uji/${r.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-muted/50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.nodeTitle}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.roadmapTitle}</span>
                  </span>
                  {r.hinted ? (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                      <Lightbulb className="size-3.5" />
                      {r.hinted} petunjuk
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ring-1 ring-inset",
                      all
                        ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground ring-border",
                    )}
                  >
                    {r.passed}/{r.total} lulus
                  </span>
                  <span className="w-32 text-right text-xs text-muted-foreground">{formatDateTime(r.finishedAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
