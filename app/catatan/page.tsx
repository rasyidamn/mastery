import { ChevronRight, NotebookText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { formatDateTime } from "@/lib/format";
import { getNoteRoadmaps } from "@/server/queries/overview";

export const metadata: Metadata = { title: "Catatan" };

/** Menu Catatan tingkat 1 (SPEC §8): daftar roadmap. Node dan isi catatan dibuka bertahap. */
export default async function NotesIndexPage() {
  const roadmaps = await getNoteRoadmaps();
  const total = roadmaps.reduce((n, r) => n + r.notes, 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Catatan" description={total ? `${total} catatan dari jawaban tutor yang kamu simpan.` : undefined} />
      {total === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Belum ada catatan.</p>
          <p>
            Di sesi belajar, blok bagian jawaban tutor yang ingin kamu simpan, lalu tekan <em>Jadikan catatan</em>. AI akan
            merapikan dan mengembangkannya menjadi catatan di node itu.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {roadmaps.map((r) => (
            <li key={r.id}>
              {r.notes ? (
                <Link
                  href={`/catatan/${r.id}`}
                  className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted/50"
                >
                  <NotebookText className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.title}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {r.notes} catatan · {r.nodes} node{r.updatedAt ? ` · ${formatDateTime(r.updatedAt)}` : ""}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-muted-foreground">
                  <NotebookText className="size-5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.title}</span>
                    <span className="block text-xs">belum ada catatan</span>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
