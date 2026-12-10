import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Lightbulb,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { NoteSection } from "@/components/notes/note-section";
import { StatusDialog } from "@/components/roadmap/status-dialog";
import { LockedBadge, StatusBadge } from "@/components/roadmap/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/format";
import { BLOOM_LABELS, NODE_STATUS_LABELS, OUTCOME_STATUS_LABELS } from "@/lib/roadmap/constants";
import { formatEstimate } from "@/lib/roadmap/display";
import { sectionTitle } from "@/lib/notes-format";
import { cn } from "@/lib/utils";
import { getNodeRoadmapId, getRoadmap, getStatusHistory, type NodeView } from "@/server/queries/roadmaps";
import { getLatestEvidence, getNodeMemory, getOpenTest, listNodeTests } from "@/server/queries/learning";
import { listNodeSessions } from "@/server/queries/sessions";

async function load(id: string) {
  const roadmapId = await getNodeRoadmapId(id);
  const roadmap = roadmapId ? await getRoadmap(roadmapId) : null;
  const node = roadmap?.nodesById[id];
  return roadmap && node ? { roadmap, node } : null;
}

export async function generateMetadata({ params }: PageProps<"/node/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await load(id);
  return { title: data?.node.title ?? "Node tidak ditemukan" };
}

export default async function NodePage({ params }: PageProps<"/node/[id]">) {
  const { id } = await params;
  const [data, history, sessions] = await Promise.all([load(id), getStatusHistory(id), listNodeSessions(id)]);
  if (!data) notFound();
  const { roadmap, node } = data;
  const outcomeIds = node.outcomes.map((o) => o.id);
  const [memory, evidence, tests, openTest] = await Promise.all([
    getNodeMemory(node.id, outcomeIds),
    getLatestEvidence(outcomeIds),
    listNodeTests(node.id),
    getOpenTest(node.id),
  ]);
  const sectionFor = (outcomeId: string | null) => memory.sections.find((s) => s.outcomeId === outcomeId);
  const activeMistakes = memory.mistakes.filter((m) => m.status === "aktif");
  const resolvedMistakes = memory.mistakes.filter((m) => m.status === "teratasi");

  const phaseIndex = roadmap.phases.findIndex((p) => p.id === node.phaseId);
  const phase = roadmap.phases[phaseIndex];
  const byId = (ids: string[]) => ids.map((pid) => roadmap.nodesById[pid]).filter(Boolean);
  const prereqs = byId(node.prerequisiteIds);
  const unmet = byId(node.access.unmetPrereqs);
  const review = byId(node.access.reviewPrereqs);
  const dependents = Object.values(roadmap.nodesById).filter((n) => n.prerequisiteIds.includes(node.id));
  const estimate = formatEstimate(node.estimateMinutes);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <nav aria-label="Lokasi" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link href={`/roadmap/${roadmap.id}`} className="hover:text-foreground hover:underline">
          {roadmap.title}
        </Link>
        <ChevronRight className="size-3.5" />
        <span>
          Fase {phaseIndex + 1} · {phase?.title}
        </span>
      </nav>

      <header className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">{node.title}</h1>
          <div className="flex shrink-0 flex-wrap gap-2 self-start">
            {node.access.locked ? null : (
              <Button asChild variant="outline">
                <Link href={openTest ? `/uji/${openTest.id}` : `/node/${node.id}/uji`}>
                  <ClipboardCheck />
                  {openTest ? "Lanjutkan uji" : "Uji akhir"}
                </Link>
              </Button>
            )}
            {node.access.locked ? null : (
              <Button asChild>
                <Link href={sessions[0] ? `/sesi/${sessions[0].id}` : `/node/${node.id}/belajar`}>
                  <MessageSquare />
                  {sessions[0] ? "Lanjutkan belajar" : "Mulai belajar"}
                </Link>
              </Button>
            )}
            <StatusDialog nodeId={node.id} status={node.status} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          {node.access.locked ? <LockedBadge /> : null}
          <StatusBadge status={node.status} />
          {node.statusSource === "manual" ? <span className="text-xs">(diubah manual)</span> : null}
          {node.status === "dikuasai" && node.reviewDueAt ? (
            <span className="text-xs">Review berikutnya {formatDate(node.reviewDueAt)}</span>
          ) : null}
          {node.status === "perlu_diulang" ? (
            <Link href="/review" className="text-xs text-orange-700 underline-offset-2 hover:underline dark:text-orange-400">
              Ada di daftar review
            </Link>
          ) : null}
          <span className="tabular-nums">
            {node.outcomeProgress.done}/{node.outcomeProgress.total} capaian lulus
          </span>
          {estimate ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden />± {estimate}
            </span>
          ) : null}
        </div>
        {node.summary ? <p className="text-muted-foreground">{node.summary}</p> : null}
      </header>

      {node.access.locked ? (
        <Alert>
          <Lock />
          <AlertTitle>Node ini masih terkunci</AlertTitle>
          <AlertDescription>
            <p>Mode berurutan: kuasai dulu prasyarat berikut.</p>
            <NodeLinks nodes={unmet} />
            <p className="mt-1">Atau ganti roadmap ke mode bebas untuk membuka semua node.</p>
          </AlertDescription>
        </Alert>
      ) : unmet.length ? (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <AlertTriangle className="text-amber-600 dark:text-amber-400" />
          <AlertTitle>Prasyarat belum dikuasai</AlertTitle>
          <AlertDescription>
            <NodeLinks nodes={unmet} />
            <p className="mt-1">
              Di chat tutor, AI akan mengajukan 1–2 pertanyaan cepat tentang prasyarat ini dulu. Keputusan lanjut atau
              mundur tetap di tangan Anda.
            </p>
          </AlertDescription>
        </Alert>
      ) : null}
      {review.length ? (
        <Alert className="border-orange-500/40 bg-orange-500/5">
          <RotateCcw className="text-orange-600 dark:text-orange-400" />
          <AlertTitle>Ada prasyarat yang perlu diulang</AlertTitle>
          <AlertDescription>
            <NodeLinks nodes={review} />
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-6">
          <Section title="Capaian belajar">
            <ol className="space-y-3">
              {node.outcomes.map((o, i) => (
                <li key={o.id} className="space-y-2 rounded-xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium leading-snug">
                      <span className="text-muted-foreground">{i + 1}. </span>
                      {o.statement}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                        o.status === "lulus"
                          ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground ring-border",
                      )}
                    >
                      {OUTCOME_STATUS_LABELS[o.status]}
                    </span>
                  </div>
                  <p className="text-xs">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                      Bloom: {BLOOM_LABELS[o.bloom]}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Kriteria lulus: </span>
                    {o.passCriteria}
                  </p>
                  {evidence[o.id] ? (
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {evidence[o.id].passed ? (
                        <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <XCircle className="size-3.5 text-red-600 dark:text-red-400" />
                      )}
                      Uji terakhir: {evidence[o.id].passed ? "lulus" : "tidak lulus"}
                      {evidence[o.id].hinted ? " (memakai petunjuk)" : ""} · {formatDateTime(evidence[o.id].gradedAt)} ·
                      <Link href={`/uji/${evidence[o.id].attemptId}`} className="underline underline-offset-2 hover:text-foreground">
                        lihat bukti
                      </Link>
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </Section>

          {node.practice ? (
            <Section title="Latihan">
              <p className="text-sm whitespace-pre-line">{node.practice}</p>
            </Section>
          ) : null}

          <Section title="Sesi belajar">
            <div className="space-y-3 rounded-2xl border bg-card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  {node.access.locked
                    ? "Chat tutor terbuka setelah node ini tidak terkunci."
                    : sessions.length
                      ? "Lanjutkan sesi sebelumnya atau mulai sesi baru."
                      : "Belajar bersama AI tutor: cek awal, materi bertahap, dan latihan."}
                </p>
                {node.access.locked ? null : (
                  <Button asChild variant="outline" className="shrink-0 self-start sm:self-auto">
                    <Link href={`/node/${node.id}/belajar`}>
                      {sessions.length ? <Plus /> : <MessageSquare />}
                      {sessions.length ? "Sesi baru" : "Mulai belajar"}
                    </Link>
                  </Button>
                )}
              </div>
              {sessions.length ? (
                <ul className="divide-y rounded-xl border">
                  {sessions.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={`/sesi/${s.id}`}
                        className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                      >
                        <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{s.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {s.messageCount} pesan · {formatDateTime(s.updatedAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </Section>

          <section id="catatan" className="scroll-mt-16 space-y-3">
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Catatan</h2>
            <p className="text-sm text-muted-foreground">
              Diperbarui AI lewat tombol <em>Perbarui catatan</em> di sesi belajar. Bagian yang kamu edit tidak akan ditimpa.
            </p>
            {[...node.outcomes.map((o, i) => ({ outcomeId: o.id as string | null, number: i + 1, statement: o.statement })), { outcomeId: null, number: 0, statement: undefined }].map(
              (sec) => {
                const note = sectionFor(sec.outcomeId);
                return (
                  <NoteSection
                    key={sec.outcomeId ?? "umum"}
                    nodeId={node.id}
                    outcomeId={sec.outcomeId}
                    title={sectionTitle(sec.number, sec.statement)}
                    content={note?.content ?? ""}
                    aiAdditions={note?.aiAdditions ?? null}
                    editedByUser={note?.editedByUser ?? false}
                    updatedLabel={note ? formatDateTime(note.updatedAt) : null}
                  />
                );
              },
            )}
          </section>

          <Section title="Kesalahan yang pernah dibuat">
            {activeMistakes.length ? (
              <ul className="space-y-2">
                {activeMistakes.map((m) => (
                  <li key={m.id} className="space-y-1 rounded-xl border border-orange-500/30 bg-orange-500/5 p-3 text-sm">
                    <p className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                      <span>
                        {m.number ? <span className="text-muted-foreground">[Capaian {m.number}] </span> : null}
                        {m.description}
                      </span>
                    </p>
                    <p className="flex items-start gap-2 text-muted-foreground">
                      <Lightbulb className="mt-0.5 size-4 shrink-0" />
                      <span>{m.correction}</span>
                    </p>
                    <p className="pl-6 text-xs text-muted-foreground">
                      Aktif · dari {m.source === "uji" ? "uji akhir" : m.source === "review" ? "review" : "sesi belajar"} · {formatDateTime(m.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Tidak ada kesalahan aktif.</Empty>
            )}
            {resolvedMistakes.length ? (
              <details className="rounded-xl border p-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground">{resolvedMistakes.length} kesalahan sudah teratasi</summary>
                <ul className="mt-3 space-y-3">
                  {resolvedMistakes.map((m) => (
                    <li key={m.id} className="space-y-0.5 border-l-2 border-emerald-500/40 pl-3">
                      <p className="line-through decoration-muted-foreground/50">{m.description}</p>
                      <p className="text-muted-foreground">{m.correction}</p>
                      {m.resolvedEvidence ? <p className="text-xs text-muted-foreground italic">Bukti: {m.resolvedEvidence}</p> : null}
                      {m.resolvedAt ? <p className="text-xs text-muted-foreground">Teratasi {formatDateTime(m.resolvedAt)}</p> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </Section>

        </div>

        <aside className="space-y-6">
          <Section title="Prasyarat">
            {prereqs.length ? <NodeLinks nodes={prereqs} withStatus /> : <Empty>Tidak ada prasyarat.</Empty>}
          </Section>
          <Section title="Menjadi prasyarat untuk">
            {dependents.length ? <NodeLinks nodes={dependents} withStatus /> : <Empty>Tidak ada.</Empty>}
          </Section>
          <Section title="Riwayat uji akhir">
            {tests.length ? (
              <ol className="space-y-2 text-sm">
                {tests.map((t) => (
                  <li key={t.id}>
                    <Link href={`/uji/${t.id}`} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 hover:bg-muted/50">
                      <span className="text-muted-foreground">{formatDateTime(t.finishedAt ?? t.createdAt)}</span>
                      <span className="font-medium tabular-nums">
                        {t.state === "berlangsung" ? "Berlangsung" : `${t.passed}/${t.total} lulus`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty>Belum pernah uji akhir.</Empty>
            )}
          </Section>
          <Section title="Riwayat status">
            {history.length ? (
              <ol className="space-y-3 text-sm">
                {history.map((h) => (
                  <li key={h.id} className="space-y-0.5 border-l-2 pl-3">
                    <p>
                      {NODE_STATUS_LABELS[h.fromStatus]} → <span className="font-medium">{NODE_STATUS_LABELS[h.toStatus]}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {h.source === "manual" ? "Manual" : "Otomatis"} · {formatDateTime(h.createdAt)}
                    </p>
                    {h.reason ? <p className="text-xs text-muted-foreground italic">“{h.reason}”</p> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <Empty>Belum ada perubahan.</Empty>
            )}
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function NodeLinks({ nodes, withStatus = false }: { nodes: NodeView[]; withStatus?: boolean }) {
  return (
    <ul className="mt-1 space-y-1.5">
      {nodes.map((n) => (
        <li key={n.id} className="flex flex-wrap items-center gap-2">
          <Link href={`/node/${n.id}`} className="font-medium underline-offset-4 hover:underline">
            {n.title}
          </Link>
          {withStatus ? <StatusBadge status={n.status} /> : null}
        </li>
      ))}
    </ul>
  );
}
