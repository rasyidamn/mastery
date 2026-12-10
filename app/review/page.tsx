import { CalendarClock, ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { PrepareReviewButton } from "@/components/review/prepare-review-button";
import { ReviewCard } from "@/components/review/review-card";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { REVIEW_FIRST_DAYS } from "@/lib/roadmap/review-rules";
import { getReviewToday } from "@/server/queries/review";

export const metadata: Metadata = { title: "Review hari ini" };

/** Review hari ini (SPEC §10): pertanyaan singkat untuk node yang perlu diulang. */
export default async function ReviewPage() {
  const r = await getReviewToday();
  const nothing = !r.open.length && !r.pending.length && !r.needsTest.length;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        title="Review hari ini"
        description={`Node yang dikuasai dijadwalkan review ${REVIEW_FIRST_DAYS} hari kemudian; makin jarang setiap kali review lulus. Jawab tanpa membuka catatan.`}
      />

      {r.pending.length ? (
        <section className="space-y-3 rounded-2xl border border-dashed p-4">
          <p className="text-sm">
            <span className="font-medium">{r.pending.length} node perlu diulang:</span>{" "}
            <span className="text-muted-foreground">{r.pending.map((p) => p.title).join(", ")}.</span>
          </p>
          <PrepareReviewButton count={Math.min(r.pending.length, 10)} />
        </section>
      ) : null}

      {r.open.length ? (
        <section className="space-y-4">
          <h2 className="font-semibold">Menunggu jawaban ({r.open.length})</h2>
          {r.open.map((item) => (
            <ReviewCard key={item.id} item={item} />
          ))}
        </section>
      ) : null}

      {nothing ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {r.done.length
            ? "Review hari ini selesai. Node yang belum lulus mendapat pertanyaan baru besok."
            : "Tidak ada yang perlu direview sekarang."}
        </p>
      ) : null}

      {r.needsTest.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Perlu uji ulang</h2>
          <p className="text-sm text-muted-foreground">Ada capaian yang belum lulus di node ini; ulangi lewat uji akhir.</p>
          <ul className="divide-y rounded-xl border">
            {r.needsTest.map((n) => (
              <li key={n.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{n.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{n.roadmapTitle}</span>
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/node/${n.id}/uji`}>
                    <ClipboardCheck />
                    Uji akhir
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {r.done.length ? (
        <section className="space-y-4">
          <h2 className="font-semibold">Sudah dijawab hari ini ({r.done.length})</h2>
          {r.done.map((item) => (
            <ReviewCard key={item.id} item={item} />
          ))}
        </section>
      ) : null}

      {r.upcoming.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Jadwal berikutnya</h2>
          <ul className="divide-y rounded-xl border">
            {r.upcoming.map((u) => (
              <li key={u.id}>
                <Link href={`/node/${u.id}`} className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/50">
                  <CalendarClock className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{u.title}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatDate(u.dueAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
