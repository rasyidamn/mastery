"use client";

import { Download, Loader2 } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { exportRoadmap } from "@/server/actions/roadmaps";

export function ExportButton({ roadmapId }: { roadmapId: string }) {
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      const res = await exportRoadmap(roadmapId);
      if (!res.ok) return void toast.error(res.error);
      const url = URL.createObjectURL(new Blob([res.data.json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = res.data.filename;
      a.click();
      URL.revokeObjectURL(url);
    });

  return (
    <Button variant="outline" size="sm" onClick={run} disabled={pending} title="Unduh definisi roadmap (tanpa progres) sebagai JSON">
      {pending ? <Loader2 className="animate-spin" /> : <Download />}
      Ekspor JSON
    </Button>
  );
}
