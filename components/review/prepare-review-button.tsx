"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { prepareReviewAction } from "@/server/actions/review";

/** Minta AI menyusun satu pertanyaan review per node yang perlu diulang. */
export function PrepareReviewButton({ count }: { count: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Pertanyaan gagal disusun</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const r = await prepareReviewAction();
            if (!r.ok) return setError(r.error);
            toast.success(`${r.data.created} pertanyaan review siap.`);
            router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {pending ? "Menyusun pertanyaan…" : `Siapkan pertanyaan (${count} node)`}
      </Button>
    </div>
  );
}
