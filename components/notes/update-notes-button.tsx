"use client";

import { Loader2, NotebookPen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { updateNotesAction } from "@/server/actions/learning";

/** Rangkum sesi ini ke catatan node (bagian per capaian + kesalahan). */
export function UpdateNotesButton({ sessionId, disabled }: { sessionId: string; disabled?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || pending}
          onClick={() =>
            startTransition(async () => {
              const r = await updateNotesAction(sessionId);
              if (!r.ok) return void toast.error(r.error);
              const { sections, newMistakes, resolvedMistakes } = r.data;
              const parts = [
                `${sections} bagian catatan diperbarui`,
                newMistakes ? `${newMistakes} kesalahan baru dicatat` : null,
                resolvedMistakes ? `${resolvedMistakes} kesalahan teratasi` : null,
              ].filter(Boolean);
              toast.success(parts.join(" · "), {
                action: { label: "Lihat", onClick: () => router.push(`/node/${r.data.nodeId}#catatan`) },
              });
              router.refresh();
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : <NotebookPen />}
          <span className="hidden sm:inline">{pending ? "Merangkum…" : "Perbarui catatan"}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Rangkum sesi ini ke catatan node dan catat kesalahan yang muncul</TooltipContent>
    </Tooltip>
  );
}
