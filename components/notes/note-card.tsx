"use client";

import { ChevronDown, MessageSquare, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Markdown } from "@/components/chat/markdown";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteNoteAction, updateNoteAction } from "@/server/actions/learning";

/** Satu catatan node: hasil rapian AI dari teks jawaban tutor yang diblok pelajar (SPEC §8). */
export function NoteCard({
  note,
  outcomeLabel,
  updatedLabel,
}: {
  note: { id: string; title: string; content: string; excerpt: string; sessionId: string | null };
  /** "Capaian 2: …" bila catatan terkait capaian. */
  outcomeLabel: string | null;
  updatedLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [showExcerpt, setShowExcerpt] = useState(false);
  const [pending, startTransition] = useTransition();

  const startEdit = () => {
    setTitle(note.title);
    setContent(note.content);
    setEditing(true);
  };

  if (editing) {
    return (
      <form
        className="space-y-2 rounded-xl border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await updateNoteAction(note.id, title, content);
            if (!r.ok) return void toast.error(r.error);
            toast.success("Catatan disimpan.");
            setEditing(false);
          });
        }}
      >
        <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Judul catatan" className="font-medium" />
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={8}
          autoFocus
          aria-label={`Isi catatan ${note.title}`}
          className="field-sizing-content min-h-40 w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <p className="text-xs text-muted-foreground">Markdown didukung.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>
            Batal
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Menyimpan…" : "Simpan"}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <article className="space-y-2 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="font-medium leading-snug">{note.title}</h3>
          {outcomeLabel ? (
            <Badge variant="secondary" className="max-w-full truncate font-normal" title={outcomeLabel}>
              {outcomeLabel}
            </Badge>
          ) : null}
        </div>
        <div className="-mt-1 -mr-2 flex shrink-0">
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={startEdit} aria-label="Edit catatan">
            <Pencil />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" disabled={pending} aria-label="Hapus catatan">
                <Trash2 />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Hapus catatan ini?</AlertDialogTitle>
                <AlertDialogDescription>&ldquo;{note.title}&rdquo; akan dihapus permanen.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Batal</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    startTransition(async () => {
                      const r = await deleteNoteAction(note.id);
                      if (!r.ok) return void toast.error(r.error);
                      toast.success("Catatan dihapus.");
                    })
                  }
                >
                  Hapus
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <Markdown text={note.content} className="text-sm leading-6" />

      {note.excerpt ? (
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setShowExcerpt((v) => !v)}
            aria-expanded={showExcerpt}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className={showExcerpt ? "size-3.5 rotate-180 transition-transform" : "size-3.5 transition-transform"} />
            Teks asli dari tutor
          </button>
          {showExcerpt ? (
            <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-wrap text-muted-foreground">{note.excerpt}</blockquote>
          ) : null}
        </div>
      ) : null}

      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>{updatedLabel}</span>
        {note.sessionId ? (
          <Link href={`/sesi/${note.sessionId}`} className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline">
            <MessageSquare className="size-3" />
            dari sesi
          </Link>
        ) : null}
      </p>
    </article>
  );
}
