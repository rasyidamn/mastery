import { ArrowRight, FileUp, Map as MapIcon, MessageSquare } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ProgressBar } from "@/components/roadmap/progress-bar";
import { Button } from "@/components/ui/button";
import { MODE_LABELS } from "@/lib/roadmap/constants";
import { listRoadmaps } from "@/server/queries/roadmaps";
import { getLatestSession } from "@/server/queries/sessions";

export const metadata: Metadata = { title: "Beranda" };

export default async function HomePage() {
  const [roadmaps, latest] = await Promise.all([listRoadmaps(), getLatestSession()]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Roadmap belajar"
        description="Materi dianggap selesai hanya setelah lulus uji akhir."
        actions={
          <Button asChild>
            <Link href="/roadmap/impor">
              <FileUp />
              Impor roadmap
            </Link>
          </Button>
        }
      />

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
