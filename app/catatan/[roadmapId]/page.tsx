import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/roadmap/status";
import { formatDateTime } from "@/lib/format";
import { getRoadmapNotes } from "@/server/queries/overview";

export async function generateMetadata({ params }: PageProps<"/catatan/[roadmapId]">): Promise<Metadata> {
  const { roadmapId } = await params;
  const data = await getRoadmapNotes(roadmapId);
  return { title: data ? `Catatan · ${data.title}` : "Catatan" };
}

/** Menu Catatan tingkat 2: node yang punya catatan, per fase. Isi catatan ada di halaman node. */
export default async function RoadmapNotesPage({ params }: PageProps<"/catatan/[roadmapId]">) {
  const { roadmapId } = await params;
  const data = await getRoadmapNotes(roadmapId);
  if (!data) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/catatan" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Semua catatan
      </Link>
      <PageHeader title={data.title} />
      {data.phases.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada catatan di roadmap ini.</p> : null}
      {data.phases.map((p) => (
        <section key={p.id} className="space-y-2">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Fase {p.number} · {p.title}
          </h2>
          <ul className="divide-y rounded-xl border">
            {p.nodes.map((n) => (
              <li key={n.id}>
                <Link href={`/node/${n.id}#catatan`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{n.title}</span>
                    <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                      <span>
                        {n.notes} catatan · {formatDateTime(n.updatedAt)}
                      </span>
                      {n.activeMistakes ? (
                        <span className="inline-flex items-center gap-1 text-orange-700 dark:text-orange-400">
                          <AlertTriangle className="size-3.5" />
                          {n.activeMistakes} kesalahan aktif
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className="hidden sm:inline-flex">
                    <StatusBadge status={n.status} />
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
