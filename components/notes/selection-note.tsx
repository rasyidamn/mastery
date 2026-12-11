"use client";

import { NotebookPen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { MAX_EXCERPT_CHARS } from "@/lib/ai/notes-prompts";
import { createNoteAction } from "@/server/actions/learning";

type Picked = { messageId: string; text: string; top: number; bottom: number; centerX: number };

/** Elemen jawaban tutor (sudah tersimpan) yang memuat node ini. */
function noteSource(node: Node | null): HTMLElement | null {
  const el = node instanceof Element ? node : node?.parentElement;
  return el?.closest<HTMLElement>("[data-note-message]") ?? null;
}

/**
 * Tombol "Jadikan catatan" yang muncul saat pelajar memblok teks di dalam satu jawaban tutor (SPEC §8).
 * Desktop: tombol mengambang di atas blok. Layar sentuh: tombol di bawah layar, supaya tidak
 * bertabrakan dengan menu salin bawaan.
 */
export function SelectionNote({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [coarse, setCoarse] = useState(false);
  const busyRef = useRef(false);

  const read = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return setPicked(null);
    const source = noteSource(sel.anchorNode);
    const messageId = source?.dataset.noteMessage;
    // Blok harus berada di dalam satu jawaban tutor yang sama.
    if (!source || !messageId || source !== noteSource(sel.focusNode)) return setPicked(null);
    const text = sel.toString().trim();
    if (!text) return setPicked(null);
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    setPicked({ messageId, text, top: rect.top, bottom: rect.bottom, centerX: rect.left + rect.width / 2 });
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const syncPointer = () => setCoarse(mq.matches);
    syncPointer();
    mq.addEventListener("change", syncPointer);

    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    document.addEventListener("selectionchange", schedule);
    // Posisi tombol mengikuti blok saat percakapan digulir.
    document.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      mq.removeEventListener("change", syncPointer);
      document.removeEventListener("selectionchange", schedule);
      document.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [read]);

  const create = async () => {
    if (!picked || busyRef.current) return;
    if (picked.text.length > MAX_EXCERPT_CHARS) {
      toast.error("Teks yang diblok terlalu panjang. Pilih bagian yang lebih pendek.");
      return;
    }
    busyRef.current = true;
    const { messageId, text } = picked;
    window.getSelection()?.removeAllRanges();
    setPicked(null);
    // Toast muncul seketika; AI butuh beberapa detik untuk merapikan catatan.
    const id = toast.loading("Membuat catatan…");
    try {
      const r = await createNoteAction(sessionId, messageId, text);
      if (!r.ok) {
        toast.error(r.error, { id });
        return;
      }
      toast.success(`Catatan disimpan: ${r.data.title}`, {
        id,
        action: { label: "Lihat", onClick: () => router.push(`/node/${r.data.nodeId}#catatan`) },
      });
    } catch {
      toast.error("Koneksi ke server terputus. Coba lagi.", { id });
    } finally {
      busyRef.current = false;
    }
  };

  // Blok yang sudah tergulir keluar layar tidak perlu tombol.
  if (!picked || picked.bottom < 0 || picked.top > window.innerHeight) return null;

  const button = (
    <Button
      type="button"
      size="sm"
      className="shadow-lg"
      // Jangan sampai klik menghapus blok sebelum teksnya terbaca.
      onMouseDown={(e) => e.preventDefault()}
      onClick={create}
    >
      <NotebookPen />
      Jadikan catatan
    </Button>
  );

  if (coarse) {
    return (
      <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+7.5rem)] z-40 flex justify-center px-4">{button}</div>
    );
  }

  // Di atas blok; bila terlalu dekat tepi atas layar, di bawahnya.
  const above = picked.top > 64;
  return (
    <div
      className="fixed z-40 -translate-x-1/2"
      style={{
        left: Math.min(Math.max(picked.centerX, 90), window.innerWidth - 90),
        top: above ? picked.top - 44 : picked.bottom + 8,
      }}
    >
      {button}
    </div>
  );
}
