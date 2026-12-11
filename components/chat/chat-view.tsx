"use client";

import { AlertTriangle, ArrowDown, ClipboardCheck, Lightbulb, Lock, RotateCcw, Shuffle } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Composer } from "@/components/chat/composer";
import { AssistantAvatar, MessageItem, StreamingMessage } from "@/components/chat/message-item";
import { SelectionNote } from "@/components/notes/selection-note";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MAX_IMAGES_PER_MESSAGE } from "@/lib/attachments";
import type { ChatStreamEvent, ChatStreamRequest } from "@/lib/chat-stream";
import { blobToBase64, ImageError, prepareImage, type PendingImage } from "@/lib/client-images";
import { cn } from "@/lib/utils";
import { stopReply } from "@/server/actions/sessions";
import type { MessageDTO } from "@/server/queries/sessions";

export type ChatKind = "tutor" | "perancang";

const KIND = {
  tutor: {
    endpoint: "/api/sesi/stream",
    path: "/sesi",
    eyebrow: "Sesi belajar baru",
    intro: "Tutor akan mengecek pemahaman awalmu dulu, lalu menjelaskan per capaian dengan pertanyaan terbuka.",
    emptyPlaceholder: "Mulai dari mana? Ceritakan juga yang sudah kamu tahu…",
    replyPlaceholder: "Jawab dengan kata-katamu sendiri…",
  },
  perancang: {
    endpoint: "/api/perancang/stream",
    path: "/perancang",
    eyebrow: "Roadmap baru",
    intro: "Perancang kurikulum akan mewawancaraimu sebentar: tujuan, level awal, waktu, konteks, dan sarana praktik.",
    emptyPlaceholder: "Apa yang ingin kamu bisa lakukan setelah belajar?",
    replyPlaceholder: "Balas…",
  },
} as const;

export type Suggestion = { title: string; detail: string; prompt: string };

/** Tombol cepat di atas kotak pesan (SPEC §11). */
const QUICK_ACTIONS = [
  { label: "Beri petunjuk", icon: Lightbulb, prompt: "Saya buntu. Beri saya petunjuk dulu, jangan langsung jawabannya." },
  {
    label: "Jelaskan dengan cara lain",
    icon: Shuffle,
    prompt: "Saya belum menangkap penjelasan tadi. Tolong jelaskan dengan cara lain (analogi atau contoh yang berbeda).",
  },
] as const;

type Phase = "idle" | "waiting" | "streaming";
type Failure = { message: string; code?: string };

export function ChatView({
  kind = "tutor",
  sessionId: initialChatId,
  nodeId,
  nodeTitle,
  initialMessages,
  initialInput = "",
  suggestions = [],
  locked = null,
  aiProblem,
  initialError = null,
}: {
  /** tutor = belajar di node; perancang = wawancara pembuat roadmap. */
  kind?: ChatKind;
  sessionId: string | null;
  /** Node yang dipelajari (tutor; dipakai untuk membuat sesi baru). */
  nodeId?: string;
  /** Judul di layar sesi baru. */
  nodeTitle: string;
  initialMessages: MessageDTO[];
  initialInput?: string;
  /** Contoh pesan pembuka di sesi baru. */
  suggestions?: Suggestion[];
  /** Pesan bila node terkunci: sesi hanya bisa dibaca. */
  locked?: string | null;
  /** Pesan bila konfigurasi AI bermasalah (ditampilkan sebelum user mengetik). */
  aiProblem?: string | null;
  /** Error dari giliran sebelumnya (mis. pesan pertama sesi baru gagal dijawab). */
  initialError?: string | null;
}) {
  const router = useRouter();
  const cfg = KIND[kind];
  const [chatId, setChatId] = useState(initialChatId);
  const [messages, setMessages] = useState(initialMessages);
  const [input, setInput] = useState(initialInput);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [streamText, setStreamText] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [elapsed, setElapsed] = useState(0);
  const [atBottom, setAtBottom] = useState(true);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatIdRef = useRef(initialChatId);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const stickRef = useRef(true);
  const bufferRef = useRef("");
  const rafRef = useRef<number | null>(null);
  // Naik setiap kali tampilan di-reset; event stream untuk tampilan sebelumnya diabaikan.
  const genRef = useRef(0);

  const busy = phase !== "idle";

  // Next.js (Activity) menyembunyikan halaman alih-alih membongkarnya. Untuk "Chat baru",
  // kosongkan state saat disembunyikan agar percakapan sebelumnya tidak muncul lagi.
  // Stream yang masih berjalan tidak diputus (jawaban tetap tersimpan di server).
  useLayoutEffect(() => {
    if (initialChatId !== null) return;
    return () => {
      genRef.current += 1;
      chatIdRef.current = null;
      setChatId(null);
      setMessages([]);
      setInput(initialInput);
      setImages([]);
      setError(null);
      setPhase("idle");
      setStreamText("");
    };
  }, [initialChatId, initialInput]);

  // Tetap menempel di bawah selama user tidak menggulir ke atas.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, streamText, phase, error]);

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickRef.current = near;
    setAtBottom(near);
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const runStream = useCallback(
    async (req: ChatStreamRequest, optimistic?: MessageDTO, pending: PendingImage[] = []) => {
      const gen = genRef.current;
      const alive = () => gen === genRef.current;
      setError(null);
      setElapsed(0);
      setStreamText("");
      setPhase("waiting");
      bufferRef.current = "";
      stickRef.current = true;
      setAtBottom(true);

      const ctrl = new AbortController();
      fetchAbortRef.current = ctrl;
      let newChatId: string | null = null;
      let failure: Failure | null = null;

      const flush = () => {
        rafRef.current = null;
        if (alive()) setStreamText(bufferRef.current);
      };

      const handle = (ev: ChatStreamEvent) => {
        if (!alive()) return;
        switch (ev.type) {
          case "session":
            newChatId = ev.sessionId;
            chatIdRef.current = ev.sessionId;
            setChatId(ev.sessionId);
            // URL langsung menjadi /sesi/<id>, seperti aplikasi chat AI pada umumnya.
            window.history.replaceState(null, "", `${cfg.path}/${ev.sessionId}`);
            break;
          case "user":
            setMessages((prev) => prev.map((m) => (m.id === optimistic?.id ? ev.message : m)));
            // Gambar sudah tersimpan di server; pratinjau lokal tidak dipakai lagi.
            pending.forEach((img) => URL.revokeObjectURL(img.previewUrl));
            break;
          case "removed":
            setMessages((prev) => prev.filter((m) => m.id !== ev.messageId));
            break;
          case "start":
            setPhase("streaming");
            break;
          case "delta":
            bufferRef.current += ev.text;
            rafRef.current ??= requestAnimationFrame(flush);
            break;
          case "done":
          case "stopped": {
            const msg = ev.message;
            if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
            bufferRef.current = "";
            setStreamText("");
            if (msg) setMessages((prev) => [...prev, msg]);
            break;
          }
          case "error":
            failure = { message: ev.error, code: ev.code };
            break;
        }
      };

      try {
        const res = await fetch(cfg.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(req),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          if (alive()) {
            if (optimistic) {
              // Pesan tidak tersimpan: kembalikan ke kotak input.
              setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
              setInput(optimistic.content);
              setImages(pending);
            }
            toast.error(data?.error ?? `Server mengembalikan status ${res.status}.`);
          }
        } else {
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buf = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += value;
            const lines = buf.split("\n");
            buf = lines.pop() ?? "";
            for (const line of lines) {
              if (line.trim()) handle(JSON.parse(line) as ChatStreamEvent);
            }
          }
          if (buf.trim()) handle(JSON.parse(buf) as ChatStreamEvent);
        }
      } catch {
        if (!ctrl.signal.aborted) {
          failure = {
            message:
              "Koneksi ke server terputus saat AI menjawab. Muat ulang halaman untuk melihat jawaban yang sudah tersimpan.",
          };
        }
      } finally {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        if (fetchAbortRef.current === ctrl) fetchAbortRef.current = null;
      }

      if (!alive()) return;
      bufferRef.current = "";
      setStreamText("");
      setPhase("idle");
      const failed = failure as Failure | null;
      if (failed) setError(failed.message);

      const id = chatIdRef.current;
      if (id) {
        if (newChatId && failed) {
          // Bawa kode error lewat URL agar pesannya tetap tampil setelah halaman disegarkan.
          window.history.replaceState(null, "", `${cfg.path}/${id}?gagal=${failed.code ?? "unknown"}`);
        } else if (!failed && window.location.search.includes("gagal=")) {
          window.history.replaceState(null, "", `${cfg.path}/${id}`);
        }
      }
      if (kind === "perancang" && newChatId && !failed) {
        // Halaman perancang punya panel kerangka; muat halaman sesinya sendiri.
        router.replace(`${cfg.path}/${newChatId}`);
      } else {
        // Perbarui data halaman (status node, daftar sesi).
        router.refresh();
      }
      textareaRef.current?.focus();
    },
    [router, cfg.endpoint, cfg.path, kind],
  );

  const addImages = async (files: File[]) => {
    const room = MAX_IMAGES_PER_MESSAGE - images.length - preparing;
    if (files.length > room) toast.error(`Maksimal ${MAX_IMAGES_PER_MESSAGE} gambar per pesan.`);
    const accepted = files.slice(0, Math.max(0, room));
    if (!accepted.length) return;
    setPreparing((n) => n + accepted.length);
    await Promise.all(
      accepted.map(async (file) => {
        try {
          const img = await prepareImage(file);
          setImages((prev) => [...prev, img]);
        } catch (err) {
          toast.error(err instanceof ImageError ? err.message : "Gambar gagal disiapkan.");
        } finally {
          setPreparing((n) => n - 1);
        }
      }),
    );
    textareaRef.current?.focus();
  };

  const removeImage = (id: string) => {
    const img = images.find((i) => i.id === id);
    if (img) URL.revokeObjectURL(img.previewUrl);
    setImages((prev) => prev.filter((i) => i.id !== id));
  };

  const send = async (override?: string) => {
    const content = (override ?? input).trim();
    const pending = override === undefined ? images : [];
    if ((!content && !pending.length) || busy || preparing) return;
    let payload: { mediaType: string; data: string }[];
    try {
      payload = await Promise.all(
        pending.map(async (img) => ({ mediaType: img.mediaType, data: await blobToBase64(img.blob) })),
      );
    } catch {
      return void toast.error("Gambar gagal dibaca. Hapus lalu tempel ulang.");
    }
    if (override === undefined) {
      setInput("");
      setImages([]);
    }
    const optimistic: MessageDTO = {
      id: `temp-${Date.now()}`,
      role: "user",
      content,
      attachments: pending.map((img) => ({ id: img.id, mediaType: img.mediaType, url: img.previewUrl })),
      aiProvider: null,
      aiModel: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    void runStream(
      {
        action: "send",
        ...(chatId ? { sessionId: chatId } : kind === "tutor" ? { nodeId } : {}),
        content,
        ...(payload.length ? { images: payload } : {}),
      },
      optimistic,
      pending,
    );
  };

  const retry = () => {
    if (chatId && !busy) void runStream({ action: "retry", sessionId: chatId });
  };

  const regenerate = useCallback(() => {
    if (chatIdRef.current) void runStream({ action: "regenerate", sessionId: chatIdRef.current });
  }, [runStream]);

  const stop = async () => {
    const id = chatIdRef.current;
    const res = id ? await stopReply(id) : null;
    // Belum ada chat (atau stream tidak terdaftar lagi): cukup putus koneksi.
    if (!res?.ok) fetchAbortRef.current?.abort();
  };

  const unanswered = !busy && !!chatId && messages.at(-1)?.role === "user";
  const lastIndex = messages.length - 1;
  const canRegenerate = !busy && !locked && !!chatId;

  const composer = (
    <Composer
      ref={textareaRef}
      value={input}
      onChange={setInput}
      images={images}
      preparingImages={preparing > 0}
      onAddImages={(files) => void addImages(files)}
      onRemoveImage={removeImage}
      onSubmit={() => void send()}
      onStop={() => void stop()}
      busy={busy}
      placeholder={messages.length ? cfg.replyPlaceholder : cfg.emptyPlaceholder}
      disabled={!!locked}
      autoFocus
    />
  );

  const lockedAlert = locked ? (
    <Alert>
      <Lock />
      <AlertTitle>Node ini terkunci</AlertTitle>
      <AlertDescription>{locked}</AlertDescription>
    </Alert>
  ) : null;

  const quickActions =
    kind === "tutor" && messages.length && !locked ? (
      <div className="mb-2 flex flex-wrap gap-1.5">
        {QUICK_ACTIONS.map((a) => (
          <Button
            key={a.label}
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={busy}
            onClick={() => void send(a.prompt)}
          >
            <a.icon />
            {a.label}
          </Button>
        ))}
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link href={`/node/${nodeId}/uji${chatId ? `?sesi=${chatId}` : ""}`}>
            <ClipboardCheck />
            Mulai uji akhir
          </Link>
        </Button>
      </div>
    ) : null;

  const aiAlert = aiProblem ? (
    <Alert variant="destructive">
      <AlertTriangle />
      <AlertTitle>AI belum siap</AlertTitle>
      <AlertDescription>{aiProblem}</AlertDescription>
    </Alert>
  ) : null;

  // Chat baru: sapaan + kotak pesan di tengah layar, seperti halaman awal aplikasi chat AI.
  if (!chatId && messages.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="m-auto w-full max-w-3xl space-y-8 px-4 py-10 md:px-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <AssistantAvatar className="size-12 [&_svg]:size-6" />
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{cfg.eyebrow}</p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{nodeTitle}</h1>
              <p className="text-muted-foreground">{cfg.intro}</p>
            </div>
          </div>
          {aiAlert}
          {lockedAlert}
          {composer}
          <div className="grid gap-2 sm:grid-cols-2">
            {suggestions.map((s) => (
              <button
                key={s.title}
                type="button"
                onClick={() => {
                  setInput(s.prompt);
                  textareaRef.current?.focus();
                }}
                className="rounded-2xl border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="block text-sm font-medium">{s.title}</span>
                <span className="block text-xs text-muted-foreground">{s.detail}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {kind === "tutor" && chatId ? <SelectionNote sessionId={chatId} /> : null}
      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 px-4 pt-8 pb-6 md:px-6">
          {aiAlert}

          {messages.map((m, i) => (
            <MessageItem
              key={m.id}
              message={m}
              isLast={i === lastIndex}
              onRegenerate={i === lastIndex && m.role === "assistant" && canRegenerate ? regenerate : undefined}
            />
          ))}

          {busy ? <StreamingMessage text={streamText} elapsed={elapsed} /> : null}

          {unanswered ? (
            <Alert variant={error ? "destructive" : "default"} className="rounded-2xl">
              <AlertTriangle />
              <AlertTitle>{error ? "AI gagal menjawab" : "Pesan terakhir belum dijawab AI"}</AlertTitle>
              <AlertDescription>
                {error ? <p>{error}</p> : null}
                <Button size="sm" variant="outline" className="mt-2" onClick={retry} disabled={!!locked}>
                  <RotateCcw />
                  Coba lagi
                </Button>
              </AlertDescription>
            </Alert>
          ) : error ? (
            <Alert variant="destructive" className="rounded-2xl">
              <AlertTriangle />
              <AlertTitle>Terjadi kesalahan</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      </div>

      <div className="pointer-events-none relative">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={scrollToBottom}
          aria-label="Gulir ke pesan terbaru"
          tabIndex={atBottom ? -1 : 0}
          className={cn(
            "absolute -top-12 left-1/2 size-8 -translate-x-1/2 rounded-full bg-background shadow-md transition-opacity",
            atBottom ? "opacity-0" : "pointer-events-auto opacity-100",
          )}
        >
          <ArrowDown />
        </Button>
      </div>

      <div className="mx-auto w-full max-w-3xl px-4 pb-4 md:px-6">
        {lockedAlert}
        {quickActions}
        {composer}
      </div>
    </div>
  );
}
