"use client";

import { CheckCircle2, CircleHelp, Loader2, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Markdown } from "@/components/chat/markdown";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { answerReviewAction } from "@/server/actions/review";
import type { ReviewItemView } from "@/server/queries/review";

/** Satu pertanyaan review: jawab (atau "Saya lupa"), lalu tampil hasil penilaian. */
export function ReviewCard({ item }: { item: ReviewItemView }) {
  const router = useRouter();
  const [answer, setAnswer] = useState("");
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"jawab" | "lupa" | null>(null);
  const graded = item.gradedAt !== null;

  const submit = (value: string | null) => {
    setMode(value === null ? "lupa" : "jawab");
    startTransition(async () => {
      const r = await answerReviewAction(item.id, value);
      if (!r.ok) return void toast.error(r.error);
      if (r.data.passed) {
        toast.success(
          r.data.statusChanged
            ? `Lulus. ${item.nodeTitle} kembali Dikuasai; review berikutnya ${r.data.nextReviewDays} hari lagi.`
            : "Lulus.",
        );
      } else toast.info("Belum lulus. Lihat umpan baliknya.");
      router.refresh();
    });
  };

  return (
    <article className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/node/${item.nodeId}`} className="font-semibold hover:underline">
            {item.nodeTitle}
          </Link>
          <p className="text-xs text-muted-foreground">
            {item.roadmapTitle} · capaian: {item.outcome}
          </p>
        </div>
        {graded ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
              item.passed
                ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
                : "bg-orange-500/10 text-orange-700 ring-orange-500/25 dark:text-orange-300",
            )}
          >
            {item.passed ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
            {item.passed ? "Lulus" : "Belum lulus"}
          </span>
        ) : null}
      </header>

      <Markdown text={item.question} />

      {graded ? (
        <div className="space-y-2 text-sm">
          <div className="rounded-xl bg-muted/50 px-3 py-2">
            <p className="text-xs font-medium text-muted-foreground">Jawabanmu</p>
            <p className="whitespace-pre-wrap">{item.answer ?? "(Saya lupa)"}</p>
          </div>
          {item.feedback ? <Markdown text={item.feedback} className="text-sm" /> : null}
          {!item.passed ? (
            <p className="text-muted-foreground">
              Node ini tetap di daftar review dan mendapat pertanyaan baru besok.{" "}
              <Link href={`/node/${item.nodeId}#catatan`} className="underline underline-offset-2">
                Baca catatan
              </Link>{" "}
              atau{" "}
              <Link href={`/node/${item.nodeId}/belajar`} className="underline underline-offset-2">
                pelajari ulang
              </Link>
              .
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <label className="sr-only" htmlFor={`review-${item.id}`}>
            Jawaban review {item.nodeTitle}
          </label>
          <textarea
            id={`review-${item.id}`}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={pending}
            rows={4}
            placeholder="Jawab singkat dengan kata-katamu sendiri, tanpa membuka catatan."
            className="field-sizing-content min-h-28 w-full rounded-xl border bg-background px-3 py-2 text-[0.9375rem] leading-6 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => submit(null)}>
              {pending && mode === "lupa" ? <Loader2 className="animate-spin" /> : <CircleHelp />}
              Saya lupa
            </Button>
            <Button disabled={pending || !answer.trim()} onClick={() => submit(answer)}>
              {pending && mode === "jawab" ? <Loader2 className="animate-spin" /> : <Send />}
              {pending && mode === "jawab" ? "Menilai…" : "Kirim jawaban"}
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
