"use client";

import { ClipboardCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { startTestAction } from "@/server/actions/learning";

/** Mulai uji akhir: AI menyusun soal (bisa ±10–60 detik), lalu pindah ke halaman uji. */
export function StartTestButton({ nodeId, sessionId }: { nodeId: string; sessionId: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Soal gagal disusun</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const r = await startTestAction(nodeId, sessionId);
            if (!r.ok) return setError(r.error);
            router.push(`/uji/${r.data.attemptId}`);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
        {pending ? "Menyusun soal…" : "Mulai uji akhir"}
      </Button>
      {pending ? <p className="text-sm text-muted-foreground">AI sedang menyusun soal. Biasanya butuh 10–60 detik.</p> : null}
    </div>
  );
}
