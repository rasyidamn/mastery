import { ArrowRight, FileUp, Map as MapIcon, MessageSquare, RotateCcw, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ProgressBar } from "@/components/roadmap/progress-bar";
import { Button } from "@/components/ui/button";
import { MODE_LABELS } from "@/lib/roadmap/constants";
import { listRoadmaps } from "@/server/queries/roadmaps";
import { listOpenDrafts } from "@/server/queries/planner";
import { countReviewDue } from "@/server/queries/review";
import { getLatestSession } from "@/server/queries/sessions";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Beranda" };

const DRAFT_STAGE_LABELS = { wawancara: "Wawancara", kerangka: "Kerangka siap", tinjau: "Menunggu ditinjau", aktif: "Aktif" } as const;

export default async function HomePage() {
  // Jadwal review diterapkan dulu (di dalam countReviewDue) supaya status roadmap di bawah sudah terkini.
  const reviewDue = await countReviewDue();
  const [roadmaps, latest, drafts] = await Promise.all([listRoadmaps(), getLatestSession(), listOpenDrafts()]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Roadmap belajar"
        description="Materi dianggap selesai hanya setelah lulus uji akhir."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/roadmap/impor">
                <FileUp />
                Impor
              </Link>
            </Button>
            <Button asChild>
              <Link href="/roadmap/baru">
                <Sparkles />
                Roadmap baru
              </Link>
            </Button>
          </div>
        }
      />

      {reviewDue ? (
        <Link
          href="/review"
          className="flex items-center gap-4 rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 transition-colors hover:bg-orange-500/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300">
            <RotateCcw className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Review hari ini</span>
            <span className="block truncate text-sm text-muted-foreground">{reviewDue} node perlu diulang</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {latest ? (
        <Link
          href={`/sesi/${latest.id}`}
          className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MessageSquare className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Lanjutkan belajar</span>
            <span className="block truncate text-sm text-muted-foreground">
              {latest.nodeTitle} · {latest.roadmapTitle}
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {drafts.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Draf roadmap</h2>
          <ul className="divide-y rounded-2xl border">
            {drafts.map((d) => (
              <li key={d.id}>
                <Link
                  href={d.stage === "tinjau" ? `/perancang/${d.id}/tinjau` : `/perancang/${d.id}`}
                  className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/50"
                >
                  <Sparkles className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{d.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {DRAFT_STAGE_LABELS[d.stage]} · {formatDateTime(d.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {roadmaps.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-16 text-center">
          <MapIcon className="size-8 text-muted-foreground" />
          <p className="font-medium">Belum ada roadmap</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Impor berkas roadmap (JSON), atau jalankan <code className="rounded bg-muted px-1">pnpm db:seed</code> untuk
            roadmap contoh.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {roadmaps.map((r) => (
            <Link
              key={r.id}
              href={`/roadmap/${r.id}`}
              className="flex flex-col gap-4 rounded-2xl border bg-card p-5 transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <div className="space-y-1.5">
                <h2 className="font-semibold leading-snug">{r.title}</h2>
                <p className="line-clamp-2 text-sm text-muted-foreground">{r.goal}</p>
              </div>
              <ProgressBar progress={r.progress} label="Node dikuasai" className="mt-auto" />
              <p className="text-xs text-muted-foreground">
                Mode {MODE_LABELS[r.mode].toLowerCase()}
                {r.inProgress ? ` · ${r.inProgress} node sedang dipelajari` : ""}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
