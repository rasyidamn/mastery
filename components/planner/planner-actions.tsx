"use client";

import { ListTree, Loader2, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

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
import { generateDetailsAction, generateOutlineAction } from "@/server/actions/planner";
import type { PlannerStage } from "@/server/queries/planner";

/** Tombol langkah pembuat roadmap: susun kerangka → rinci node → tinjau → aktif. */
export function PlannerActions({
  sessionId,
  stage,
  canOutline,
  roadmapId,
}: {
  sessionId: string;
  stage: PlannerStage;
  /** Wawancara sudah berisi jawaban AI. */
  canOutline: boolean;
  roadmapId: string | null;
}) {
  const router = useRouter();
  const [running, setRunning] = useState<"outline" | "details" | null>(null);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string; list?: string[] } | null>(null);

  const run = (kind: "outline" | "details") => {
    // Di luar transition supaya spinner langsung tampil: setState di dalam async transition
    // baru dirender setelah seluruh aksi selesai (bisa 1–3 menit).
    setError(null);
    setRunning(kind);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof generateOutlineAction | typeof generateDetailsAction>>;
      try {
        r = kind === "outline" ? await generateOutlineAction(sessionId) : await generateDetailsAction(sessionId);
      } catch {
        setRunning(null);
        setError({ message: "Koneksi ke server terputus. Muat ulang halaman, lalu coba lagi." });
        return;
      }
      setRunning(null);
      if (!r.ok) {
        setError({ message: r.error, list: "errors" in r ? r.errors : undefined });
        return;
      }
      if (kind === "outline" && "phases" in r.data) toast.success(`Kerangka siap: ${r.data.phases} fase, ${r.data.nodes} node.`);
      if (kind === "details" && "problems" in r.data) {
        toast.success(r.data.problems ? `Node sudah dirinci; ada ${r.data.problems} hal untuk diperiksa.` : "Semua node sudah dirinci.");
        router.push(`/perancang/${sessionId}/tinjau`);
      }
    });
  };

  const busy = running !== null;
  const outlineLabel = stage === "wawancara" ? "Susun kerangka" : "Susun ulang kerangka";

  if (stage === "aktif") {
    return roadmapId ? (
      <Button asChild className="w-full">
        <Link href={`/roadmap/${roadmapId}`}>Buka roadmap</Link>
      </Button>
    ) : null;
  }

  const outlineButton = (
    <Button
      variant={stage === "wawancara" ? "default" : "outline"}
      className="w-full"
      disabled={busy || !canOutline}
      onClick={stage === "tinjau" ? undefined : () => run("outline")}
    >
      {running === "outline" ? <Loader2 className="animate-spin" /> : stage === "wawancara" ? <ListTree /> : <RefreshCw />}
      {running === "outline" ? "Menyusun kerangka…" : outlineLabel}
    </Button>
  );

  return (
    <div className="space-y-2">
      {stage === "tinjau" ? (
        <Button asChild className="w-full">
          <Link href={`/perancang/${sessionId}/tinjau`}>Tinjau &amp; edit</Link>
        </Button>
      ) : null}
      {stage === "kerangka" ? (
        <Button className="w-full" disabled={busy} onClick={() => run("details")}>
          {running === "details" ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {running === "details" ? "Merinci node…" : "Rinci semua node"}
        </Button>
      ) : null}
      {stage === "tinjau" ? (
        <AlertDialog>
          <AlertDialogTrigger asChild>{outlineButton}</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Susun ulang kerangka?</AlertDialogTitle>
              <AlertDialogDescription>
                Perincian dan editan di halaman tinjau akan dibuang, lalu node perlu dirinci lagi.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction onClick={() => run("outline")}>Susun ulang</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        outlineButton
      )}
      {!canOutline ? <p className="text-xs text-muted-foreground">Jawab beberapa pertanyaan wawancara dulu.</p> : null}
      {running ? (
        <p className="text-xs text-muted-foreground">
          {running === "outline" ? "Biasanya 20–90 detik." : "Semua fase dirinci bersamaan; biasanya 1–3 menit."}
        </p>
      ) : null}
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Gagal</AlertTitle>
          <AlertDescription>
            <p>{error.message}</p>
            {error.list?.length ? (
              <ul className="mt-1 list-disc pl-4">
                {error.list.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
