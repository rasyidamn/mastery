"use client";

import { Pencil, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Markdown } from "@/components/chat/markdown";
import { Button } from "@/components/ui/button";
import { saveNoteAction } from "@/server/actions/learning";

/**
 * Satu bagian catatan node. Setelah diedit pelajar, AI tidak menimpanya lagi; tambahan AI tampil
 * terpisah di bawahnya dan ikut tergabung saat pelajar menyimpan editannya.
 */
export function NoteSection({
  nodeId,
  outcomeId,
  title,
  content,
  aiAdditions,
  editedByUser,
  updatedLabel,
}: {
  nodeId: string;
  outcomeId: string | null;
  title: string;
  content: string;
  aiAdditions: string | null;
  editedByUser: boolean;
  updatedLabel: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const empty = !content.trim() && !aiAdditions?.trim();

  const startEdit = () => {
    setDraft([content, aiAdditions].filter((s) => s?.trim()).join("\n\n"));
    setEditing(true);
  };

  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-medium leading-snug">{title}</h3>
        {editing ? null : (
          <Button variant="ghost" size="sm" className="-mt-1 -mr-2 shrink-0 text-muted-foreground" onClick={startEdit}>
            <Pencil />
            {empty ? "Tulis" : "Edit"}
          </Button>
        )}
      </div>
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const r = await saveNoteAction(nodeId, outcomeId, draft);
              if (!r.ok) return void toast.error(r.error);
              toast.success("Catatan disimpan.");
              setEditing(false);
            });
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            autoFocus
            aria-label={`Catatan ${title}`}
            className="field-sizing-content min-h-40 w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <p className="text-xs text-muted-foreground">Markdown didukung. Setelah kamu edit, AI hanya menambahkan di bawahnya.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Menyimpan…" : "Simpan"}
            </Button>
          </div>
        </form>
      ) : empty ? (
        <p className="text-sm text-muted-foreground">Belum ada catatan.</p>
      ) : (
        <>
          {content.trim() ? <Markdown text={content} className="text-sm leading-6" /> : null}
          {aiAdditions?.trim() ? (
            <div className="space-y-1 border-l-2 border-primary/30 pl-3">
              <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Sparkles className="size-3" /> Tambahan AI
              </p>
              <Markdown text={aiAdditions} className="text-sm leading-6" />
            </div>
          ) : null}
          {updatedLabel ? (
            <p className="text-xs text-muted-foreground">
              {editedByUser ? "Diedit kamu" : "Ditulis AI"} · {updatedLabel}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
