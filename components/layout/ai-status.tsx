import { connection } from "next/server";

import { getAIStatus } from "@/lib/ai";

/** Info provider & model AI yang aktif (footer sidebar). */
export async function AIStatus() {
  await connection();
  const status = getAIStatus();

  if (!status.ok) {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs" title={status.errors.join("\n")}>
        <p className="flex items-center gap-1.5 font-medium text-destructive">
          <span className="size-2 rounded-full bg-destructive" />
          AI belum siap
        </p>
        <p className="mt-0.5 line-clamp-3 text-muted-foreground">{status.errors.join("; ")}</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg px-2 py-1.5 text-xs" title={`${status.provider} · ${status.model}`}>
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
        </span>
        AI aktif
      </p>
      <p className="mt-0.5 truncate font-mono font-medium">{status.provider}</p>
      <p className="truncate font-mono text-muted-foreground">
        {status.model === "default" ? "model bawaan CLI" : status.model}
      </p>
    </div>
  );
}
