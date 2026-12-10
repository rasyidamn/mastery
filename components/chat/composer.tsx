"use client";

import { ArrowUp, ImagePlus, Loader2, Lock, Square, X } from "lucide-react";
import { forwardRef, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { IMAGE_MEDIA_TYPES, MAX_IMAGES_PER_MESSAGE } from "@/lib/attachments";
import { imageFiles, type PendingImage } from "@/lib/client-images";
import { cn } from "@/lib/utils";

/**
 * Kotak pesan ala aplikasi chat AI: tumbuh mengikuti isi, Enter kirim, tombol Stop saat AI menjawab.
 * Gambar bisa ditempel (Ctrl+V), diseret ke kotak pesan, atau dipilih lewat tombol gambar.
 */
export const Composer = forwardRef<
  HTMLTextAreaElement,
  {
    value: string;
    onChange: (value: string) => void;
    images: PendingImage[];
    /** Sedang menyiapkan (mengecilkan) gambar. */
    preparingImages?: boolean;
    onAddImages: (files: File[]) => void;
    onRemoveImage: (id: string) => void;
    onSubmit: () => void;
    onStop: () => void;
    busy: boolean;
    disabled?: boolean;
    placeholder?: string;
    autoFocus?: boolean;
    className?: string;
  }
>(function Composer(
  {
    value,
    onChange,
    images,
    preparingImages,
    onAddImages,
    onRemoveImage,
    onSubmit,
    onStop,
    busy,
    disabled,
    placeholder,
    autoFocus,
    className,
  },
  ref,
) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const canSend = !busy && !disabled && !preparingImages && (value.trim().length > 0 || images.length > 0);
  const full = images.length >= MAX_IMAGES_PER_MESSAGE;

  return (
    <div className={cn("w-full", className)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSubmit();
        }}
        onDragOver={(e) => {
          if (disabled || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          setDragging(false);
          const files = imageFiles(e.dataTransfer.files);
          if (disabled || !files.length) return;
          e.preventDefault();
          onAddImages(files);
        }}
        className={cn(
          "flex flex-col gap-2 rounded-3xl border bg-background p-2.5 shadow-sm transition-shadow",
          "focus-within:border-ring/60 focus-within:shadow-md dark:bg-muted/30",
          dragging && "border-primary ring-2 ring-primary/30",
        )}
      >
        {images.length || preparingImages ? (
          <ul className="flex flex-wrap gap-2 px-1 pt-1" aria-label="Gambar terlampir">
            {images.map((img, i) => (
              <li key={img.id} className="group/img relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau blob: lokal */}
                <img
                  src={img.previewUrl}
                  alt={`Gambar ${i + 1}`}
                  className="size-16 rounded-xl border object-cover"
                />
                <button
                  type="button"
                  onClick={() => onRemoveImage(img.id)}
                  aria-label={`Hapus gambar ${i + 1}`}
                  className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-background text-foreground shadow-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
            {preparingImages ? (
              <li className="flex size-16 items-center justify-center rounded-xl border text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin" />
                <span className="sr-only">Menyiapkan gambar…</span>
              </li>
            ) : null}
          </ul>
        ) : null}
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSubmit();
            }
          }}
          onPaste={(e) => {
            // Screenshot / gambar yang disalin. Bila clipboard juga berisi teks (mis. sel Excel
            // yang ikut tersalin sebagai gambar), teksnya yang ditempel seperti biasa.
            const files = imageFiles(e.clipboardData.files);
            if (!files.length || e.clipboardData.getData("text/plain").trim()) return;
            e.preventDefault();
            onAddImages(files);
          }}
          rows={1}
          placeholder={placeholder ?? "Tulis pesan…"}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-label="Pesan"
          className="field-sizing-content max-h-60 min-h-11 w-full resize-none bg-transparent px-2.5 pt-1.5 text-[0.9375rem] leading-6 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept={IMAGE_MEDIA_TYPES.join(",")}
              multiple
              hidden
              onChange={(e) => {
                const files = imageFiles(e.target.files);
                e.target.value = "";
                if (files.length) onAddImages(files);
              }}
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 rounded-full text-muted-foreground"
                  disabled={disabled || full}
                  onClick={() => fileRef.current?.click()}
                  aria-label="Lampirkan gambar"
                >
                  <ImagePlus className="size-4.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {full ? `Maksimal ${MAX_IMAGES_PER_MESSAGE} gambar` : "Lampirkan gambar (atau tempel dengan Ctrl+V)"}
              </TooltipContent>
            </Tooltip>
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">
              <kbd className="font-sans">Enter</kbd> kirim · <kbd className="font-sans">Shift+Enter</kbd> baris baru ·{" "}
              <kbd className="font-sans">Ctrl+V</kbd> tempel gambar
            </span>
          </div>
          {busy ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type="button" size="icon" className="size-9 rounded-full" onClick={onStop} aria-label="Hentikan">
                  <Square className="size-3.5 fill-current" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Hentikan jawaban</TooltipContent>
            </Tooltip>
          ) : (
            <Button type="submit" size="icon" className="size-9 rounded-full" disabled={!canSend} aria-label="Kirim">
              <ArrowUp className="size-4.5" />
            </Button>
          )}
        </div>
      </form>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
        <Lock className="size-3 shrink-0" />
        AI bisa keliru. Status capaian hanya berubah lewat uji akhir, bukan dari obrolan.
      </p>
    </div>
  );
});
