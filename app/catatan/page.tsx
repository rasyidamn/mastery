import { AlertTriangle, NotebookText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/roadmap/status";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getNotesIndex } from "@/server/queries/overview";

export const metadata: Metadata = { title: "Catatan" };

/** Indeks catatan (SPEC §8): tautan ke catatan setiap node, per roadmap dan fase. Isinya tetap di halaman node. */
export default async function NotesIndexPage() {
  const index = await getNotesIndex();
  const total = index.flatMap((r) => r.phases.flatMap((p) => p.nodes)).filter((n) => n.sections > 0).length;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title="Catatan"
        description={`${total} node sudah punya catatan. Catatan dibuat dari tombol "Perbarui catatan" di sesi belajar.`}
      />
      {index.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada roadmap.</p> : null}
      {index.map((r) => (
        <section key={r.id} className="space-y-4">
          <h2 className="text-lg font-semibold">{r.title}</h2>
          {r.phases.map((p, pi) => (
            <div key={p.id} className="space-y-2">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Fase {pi + 1} · {p.title}
              </p>
              <ul className="divide-y rounded-xl border">
                {p.nodes.map((n) => (
                  <li key={n.id}>
                    <Link
                      href={`/node/${n.id}#catatan`}
                      className={cn("flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/50", !n.sections && "text-muted-foreground")}
                    >
                      <NotebookText className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{n.title}</span>
                        <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                          <span>{n.sections ? `${n.sections} bagian · ${n.updatedAt ? formatDateTime(n.updatedAt) : ""}` : "belum ada catatan"}</span>
                          {n.activeMistakes ? (
                            <span className="inline-flex items-center gap-1 text-orange-700 dark:text-orange-400">
                              <AlertTriangle className="size-3.5" />
                              {n.activeMistakes} kesalahan aktif
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <StatusBadge status={n.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
