"use client";

import { AlertTriangle, Lightbulb, Loader2, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Markdown } from "@/components/chat/markdown";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { BLOOM_LABELS, type BloomLevel } from "@/lib/roadmap/constants";
import { cancelTestAction, requestHintAction, saveAnswerAction, submitTestAction } from "@/server/actions/learning";

export type TestFormItem = {
  id: string;
  outcomeNumber: number;
  statement: string;
  bloom: BloomLevel;
  question: string;
  answer: string;
  hint: string | null;
};

/** Mengerjakan uji akhir: jawaban tersimpan otomatis, petunjuk dengan peringatan, lalu kirim untuk dinilai. */
export function TestForm({ attemptId, nodeId, items }: { attemptId: string; nodeId: string; items: TestFormItem[] }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, i.answer])));
  const [hints, setHints] = useState<Record<string, string | null>>(() => Object.fromEntries(items.map((i) => [i.id, i.hint])));
  const [hintLoading, setHintLoading] = useState<string | null>(null);
  const [grading, startGrading] = useTransition();
  const [cancelling, startCancel] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const saved = useRef<Record<string, string>>(Object.fromEntries(items.map((i) => [i.id, i.answer])));

  const empty = items.filter((i) => !answers[i.id]?.trim()).length;
  const busy = grading || cancelling;

  const save = (id: string) => {
    const value = answers[id] ?? "";
    if (saved.current[id] === value) return;
    saved.current[id] = value;
    void saveAnswerAction(id, value);
  };

  const askHint = async (id: string) => {
    setHintLoading(id);
    const r = await requestHintAction(id, answers[id] ?? "");
    setHintLoading(null);
    if (!r.ok) return toast.error(r.error);
    setHints((h) => ({ ...h, [id]: r.data.hint }));
  };

  const submit = () =>
    startGrading(async () => {
      setError(null);
      const r = await submitTestAction(attemptId, answers);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success("Jawaban sudah dinilai.");
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <ol className="space-y-6">
        {items.map((item, idx) => {
          const hint = hints[item.id];
          return (
            <li key={item.id} className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Soal {idx + 1}</span>
                <span>·</span>
                <span>
                  Capaian {item.outcomeNumber}: {item.statement}
                </span>
                <span className="rounded bg-muted px-1.5 py-0.5 font-medium">Bloom: {BLOOM_LABELS[item.bloom]}</span>
              </div>
              <Markdown text={item.question} />
              {hint ? (
                <Alert className="border-amber-500/40 bg-amber-500/5">
                  <Lightbulb className="text-amber-600 dark:text-amber-400" />
                  <AlertTitle>Petunjuk (capaian ini tidak lulus pada percobaan ini)</AlertTitle>
                  <AlertDescription>
                    <Markdown text={hint} className="text-sm" />
                  </AlertDescription>
                </Alert>
              ) : null}
              <label className="sr-only" htmlFor={`jawaban-${item.id}`}>
                Jawaban soal {idx + 1}
              </label>
              <textarea
                id={`jawaban-${item.id}`}
                value={answers[item.id] ?? ""}
                onChange={(e) => setAnswers((a) => ({ ...a, [item.id]: e.target.value }))}
                onBlur={() => save(item.id)}
                disabled={busy}
                rows={6}
                placeholder="Jawab dengan kata-katamu sendiri. Tunjukkan langkah dan alasannya."
                className="field-sizing-content min-h-36 w-full rounded-xl border bg-background px-3 py-2 text-[0.9375rem] leading-6 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
              />
              {hint ? null : (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={busy || hintLoading !== null}>
                      {hintLoading === item.id ? <Loader2 className="animate-spin" /> : <Lightbulb />}
                      {hintLoading === item.id ? "Menyiapkan petunjuk…" : "Minta petunjuk"}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Minta petunjuk?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Capaian {item.outcomeNumber} otomatis <strong>tidak lulus</strong> pada percobaan ini bila kamu
                        menerima petunjuk. Permintaan ini dicatat. Kamu bisa menguji ulang capaian ini nanti dengan soal lain.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Tidak jadi</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void askHint(item.id)}>Ya, beri petunjuk</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </li>
          );
        })}
      </ol>

      {error ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Penilaian gagal</AlertTitle>
          <AlertDescription>{error} Jawabanmu sudah tersimpan; kirim ulang untuk menilai lagi.</AlertDescription>
        </Alert>
      ) : null}

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t bg-background/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 md:-mx-8 md:px-8">
        <p className="text-sm text-muted-foreground">
          {grading
            ? "Penilai sedang memeriksa jawabanmu. Biasanya butuh 20–90 detik."
            : empty
              ? `${empty} soal belum dijawab.`
              : "Semua soal sudah dijawab."}
        </p>
        <div className="flex gap-2">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" disabled={busy}>
                <X />
                Batalkan
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Batalkan uji ini?</AlertDialogTitle>
                <AlertDialogDescription>
                  Status tidak berubah. Uji berikutnya memakai soal baru.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Lanjutkan uji</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    startCancel(async () => {
                      const r = await cancelTestAction(attemptId);
                      if (!r.ok) return void toast.error(r.error);
                      router.push(`/node/${nodeId}`);
                    })
                  }
                >
                  Batalkan uji
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {empty ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button disabled={busy}>
                  {grading ? <Loader2 className="animate-spin" /> : <Send />}
                  {grading ? "Menilai…" : "Kirim untuk dinilai"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Ada soal yang belum dijawab</AlertDialogTitle>
                  <AlertDialogDescription>
                    {empty} soal belum dijawab dan akan dianggap tidak lulus. Tetap kirim?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Kembali menjawab</AlertDialogCancel>
                  <AlertDialogAction onClick={submit}>Tetap kirim</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <Button onClick={submit} disabled={busy}>
              {grading ? <Loader2 className="animate-spin" /> : <Send />}
              {grading ? "Menilai…" : "Kirim untuk dinilai"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
