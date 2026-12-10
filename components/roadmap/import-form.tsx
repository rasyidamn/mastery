"use client";

import { AlertTriangle, CheckCircle2, FileUp, Loader2, SearchCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { importRoadmap, previewRoadmapImport, type ImportPreview } from "@/server/actions/roadmaps";

type Check = { kind: "ok"; preview: ImportPreview } | { kind: "error"; errors: string[] } | null;

export function ImportForm() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [json, setJson] = useState("");
  const [check, setCheck] = useState<Check>(null);
  const [checking, startCheck] = useTransition();
  const [importing, startImport] = useTransition();
  const busy = checking || importing;

  const runCheck = (text: string) => {
    if (!text.trim()) return;
    startCheck(async () => {
      const res = await previewRoadmapImport(text);
      setCheck(res.ok ? { kind: "ok", preview: res.data } : { kind: "error", errors: res.errors });
    });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setJson(text);
    runCheck(text);
    if (fileRef.current) fileRef.current.value = "";
  };

  const runImport = () =>
    startImport(async () => {
      const res = await importRoadmap(json);
      if (!res.ok) return setCheck({ kind: "error", errors: res.errors });
      toast.success("Roadmap diimpor.");
      router.push(`/roadmap/${res.data.roadmapId}`);
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
          <FileUp />
          Pilih berkas JSON
        </Button>
      </div>

      <Textarea
        value={json}
        onChange={(e) => {
          setJson(e.target.value);
          setCheck(null);
        }}
        placeholder='Atau tempel isi JSON di sini, mis. { "version": 1, "roadmap": { … } }'
        rows={14}
        spellCheck={false}
        aria-label="Isi JSON roadmap"
        className="font-mono text-xs"
      />

      {check?.kind === "error" ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Berkas belum valid ({check.errors.length} masalah)</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {check.errors.slice(0, 30).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {check.errors.length > 30 ? <p className="mt-1">…dan {check.errors.length - 30} lainnya.</p> : null}
          </AlertDescription>
        </Alert>
      ) : check?.kind === "ok" ? (
        <Alert>
          <CheckCircle2 className="text-emerald-600 dark:text-emerald-400" />
          <AlertTitle>{check.preview.title}</AlertTitle>
          <AlertDescription>
            {check.preview.phases} fase · {check.preview.nodes} node · {check.preview.outcomes} capaian. Siap diimpor.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => runCheck(json)} disabled={busy || !json.trim()}>
          {checking ? <Loader2 className="animate-spin" /> : <SearchCheck />}
          Periksa
        </Button>
        <Button type="button" onClick={runImport} disabled={busy || check?.kind !== "ok"}>
          {importing ? <Loader2 className="animate-spin" /> : <FileUp />}
          Impor roadmap
        </Button>
      </div>
    </div>
  );
}
