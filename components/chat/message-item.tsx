"use client";

import { RefreshCw, Sparkles } from "lucide-react";
import { memo } from "react";

import { CopyButton } from "@/components/chat/copy-button";
import { Markdown } from "@/components/chat/markdown";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MessageDTO } from "@/server/queries/sessions";

export function AssistantAvatar({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary ring-1 ring-primary/15",
        className,
      )}
      aria-hidden
    >
      <Sparkles className="size-4" />
    </div>
  );
}

export const MessageItem = memo(function MessageItem({
  message,
  isLast,
  onRegenerate,
}: {
  message: MessageDTO;
  isLast: boolean;
  /** Ada bila jawaban ini boleh dibuat ulang (jawaban terakhir, chat terbuka, AI tidak sedang menjawab). */
  onRegenerate?: () => void;
}) {
  const time = formatDateTime(message.createdAt);

  if (message.role === "user") {
    const images = message.attachments;
    return (
      <div className="group flex flex-col items-end gap-1" data-role="user">
        {images.length ? (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
            {images.map((img, i) => (
              <a
                key={img.id}
                href={img.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block overflow-hidden rounded-2xl border bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- gambar dari /api/attachments atau blob: lokal */}
                <img
                  src={img.url}
                  alt={`Gambar lampiran ${i + 1}`}
                  loading="lazy"
                  className={cn("object-cover", images.length === 1 ? "max-h-72 max-w-full" : "size-32 sm:size-40")}
                />
              </a>
            ))}
          </div>
        ) : null}
        {message.content ? (
          <div className="max-w-[85%] rounded-3xl bg-muted px-4 py-2.5 text-[0.9375rem] leading-7 break-words whitespace-pre-wrap">
            {message.content}
          </div>
        ) : null}
        <div className="flex items-center gap-1 text-xs text-muted-foreground opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
          <span>{time}</span>
          {message.content ? <CopyButton text={message.content} label="Salin pesan" /> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="group flex gap-3 sm:gap-4" data-role="assistant">
      <AssistantAvatar className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-2">
        {/* Penanda untuk "Jadikan catatan" (components/notes/selection-note.tsx); hanya pesan yang sudah tersimpan. */}
        <div data-note-message={message.id.startsWith("temp-") ? undefined : message.id}>
          <Markdown text={message.content} />
        </div>
        <div
          className={cn(
            "-ml-1.5 flex flex-wrap items-center gap-0.5 text-xs text-muted-foreground transition-opacity",
            !isLast && "md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100",
          )}
        >
          <CopyButton text={message.content} label="Salin jawaban" />
          {onRegenerate ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  onClick={onRegenerate}
                  aria-label="Buat ulang jawaban"
                >
                  <RefreshCw />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Buat ulang jawaban</TooltipContent>
            </Tooltip>
          ) : null}
          <span className="ml-1.5 truncate">
            {message.aiProvider ?? "AI"}
            {message.aiModel ? ` · ${message.aiModel}` : ""} · {time}
          </span>
        </div>
      </div>
    </div>
  );
});

/** Jawaban yang sedang dialirkan: indikator "berpikir" sebelum teks pertama, lalu teks bertahap. */
export function StreamingMessage({ text, elapsed }: { text: string; elapsed: number }) {
  return (
    <div className="flex gap-3 sm:gap-4" data-role="assistant" data-streaming="true">
      <AssistantAvatar className="mt-0.5" />
      <div className="min-w-0 flex-1" aria-live="polite">
        {text ? (
          <>
            <Markdown text={text} />
            <span className="mt-1 inline-block size-2.5 animate-pulse rounded-full bg-foreground/70 align-middle" />
          </>
        ) : (
          <p className="flex h-8 items-center gap-2 text-[0.9375rem]" role="status">
            <span className="shimmer-text font-medium">Sedang berpikir…</span>
            {elapsed >= 3 ? <span className="text-xs text-muted-foreground tabular-nums">{elapsed} dtk</span> : null}
          </p>
        )}
      </div>
    </div>
  );
}
