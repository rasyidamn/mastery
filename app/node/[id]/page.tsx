import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CornerDownRight,
  Dumbbell,
  History,
  Lightbulb,
  Lock,
  MessageSquare,
  Milestone,
  Plus,
  RotateCcw,
  StickyNote,
  Target,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MobileActionBar, MOBILE_ACTION_BAR_PADDING } from "@/components/layout/mobile-action-bar";
import { NoteCard } from "@/components/notes/note-card";
import { NodeActionsMenu } from "@/components/roadmap/node-actions-menu";
import { OutcomeRow } from "@/components/roadmap/outcome-row";
import { OutcomeRing } from "@/components/roadmap/outcome-ring";
import { LockedBadge, StatusBadge } from "@/components/roadmap/status";
import { EmptyState } from "@/components/shared/empty-state";
import { Section } from "@/components/shared/section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDate, formatDateTime } from "@/lib/format";
import { NODE_STATUS_LABELS } from "@/lib/roadmap/constants";
import { formatEstimate } from "@/lib/roadmap/display";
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
  const locked = node.access.locked;
  const learnHref = sessions[0] ? `/sesi/${sessions[0].id}` : `/node/${node.id}/belajar`;
  const learnLabel = sessions[0] ? "Lanjutkan belajar" : "Mulai belajar";
  const testHref = openTest ? `/uji/${openTest.id}` : `/node/${node.id}/uji`;
  const testLabel = openTest ? "Lanjutkan uji" : "Uji akhir";

  return (
    <div className={cn("mx-auto max-w-5xl space-y-6", !locked && MOBILE_ACTION_BAR_PADDING)}>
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
            {locked ? null : (
              <Button asChild variant="outline">
                <Link href={testHref}>
                  <ClipboardCheck />
                  {testLabel}
                </Link>
              </Button>
            )}
            {locked ? null : (
              <Button asChild>
                <Link href={learnHref}>
                  <MessageSquare />
                  {learnLabel}
                </Link>
              </Button>
            )}
            <NodeActionsMenu nodeId={node.id} status={node.status} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          {locked ? <LockedBadge /> : null}
          <StatusBadge status={node.status} />
          <span className="inline-flex items-center gap-1.5">
            <OutcomeRing done={node.outcomeProgress.done} total={node.outcomeProgress.total} />
            <span className="tabular-nums">
              {node.outcomeProgress.done}/{node.outcomeProgress.total} capaian lulus
            </span>
          </span>
          {estimate ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  aria-label={`Estimasi belajar ± ${estimate}`}
                  className="inline-flex cursor-help items-center gap-1"
                >
                  <Clock className="size-3.5" aria-hidden />
                </span>
              </TooltipTrigger>
              <TooltipContent>Estimasi belajar: ± {estimate}</TooltipContent>
            </Tooltip>
          ) : null}
          {node.statusSource === "manual" ? <span className="text-xs">status diubah manual</span> : null}
          {node.status === "dikuasai" && node.reviewDueAt ? (
            <span className="text-xs">review berikutnya {formatDate(node.reviewDueAt)}</span>
          ) : null}
          {node.status === "perlu_diulang" ? (
            <Link href="/review" className="text-xs text-orange-700 underline-offset-2 hover:underline dark:text-orange-400">
              Ada di daftar review
            </Link>
          ) : null}
        </div>
        {node.summary ? <p className="text-muted-foreground">{node.summary}</p> : null}
      </header>

      {locked ? (
        <Alert>
          <Lock />
          <AlertTitle>Node ini masih terkunci</AlertTitle>
          <AlertDescription>
            <NodeLinks nodes={unmet} />
            <p className="mt-1">Mode berurutan: kuasai prasyarat di atas, atau ganti ke mode bebas.</p>
          </AlertDescription>
        </Alert>
      ) : unmet.length ? (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <AlertTriangle className="text-amber-600 dark:text-amber-400" />
          <AlertTitle>Prasyarat belum dikuasai</AlertTitle>
          <AlertDescription>
            <NodeLinks nodes={unmet} />
            <details className="mt-1">
              <summary className="cursor-pointer list-none text-xs underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
                AI akan memeriksa prasyarat ini dulu
              </summary>
              <p className="mt-1 text-xs">
                Di sesi pertama, tutor mengajukan 1–2 pertanyaan cepat tentang prasyarat di atas. Lanjut atau mundur,
                keputusan tetap di tangan Anda.
              </p>
            </details>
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

      <Section icon={Target} title="Capaian belajar" count={node.outcomes.length}>
        <ol className="space-y-2">
          {node.outcomes.map((o, i) => (
            <OutcomeRow
              key={o.id}
              index={i + 1}
              statement={o.statement}
              status={o.status}
              bloom={o.bloom}
              passCriteria={o.passCriteria}
            >
              {evidence[o.id] ? (
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {evidence[o.id].passed ? (
                    <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="size-3.5 text-red-600 dark:text-red-400" />
                  )}
                  Uji terakhir: {evidence[o.id].passed ? "lulus" : "tidak lulus"}
                  {evidence[o.id].hinted ? " (memakai petunjuk)" : ""} · {formatDateTime(evidence[o.id].gradedAt)} ·{" "}
                  <Link href={`/uji/${evidence[o.id].attemptId}`} className="underline underline-offset-2 hover:text-foreground">
                    lihat bukti
                  </Link>
                </p>
              ) : null}
            </OutcomeRow>
          ))}
        </ol>
      </Section>

      {node.practice ? (
        <Section icon={Dumbbell} title="Latihan">
          <p className="text-sm whitespace-pre-line">{node.practice}</p>
        </Section>
      ) : null}

      <Section
        icon={MessageSquare}
        title="Sesi belajar"
        count={sessions.length || undefined}
        action={
          locked ? null : (
            <Button asChild variant="outline" size="sm">
              <Link href={`/node/${node.id}/belajar`}>
                {sessions.length ? <Plus /> : <MessageSquare />}
                {sessions.length ? "Sesi baru" : "Mulai belajar"}
              </Link>
            </Button>
          )
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {locked
              ? "Chat tutor terbuka setelah node ini tidak terkunci."
              : sessions.length
                ? "Lanjutkan sesi terakhir, atau mulai sesi baru."
                : "Cek awal, materi bertahap, dan latihan bersama AI tutor."}
          </p>
          {sessions.length ? (
            <ul className="divide-y rounded-xl border">
              {sessions.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/sesi/${s.id}`}
                    className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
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

      <Section id="catatan" icon={StickyNote} title="Catatan" count={memory.notes.length} className="scroll-mt-16">
        {memory.notes.length ? (
          <div className="space-y-3">
            {memory.notes.map((n) => (
              <NoteCard
                key={n.id}
                note={n}
                outcomeLabel={n.number ? `Capaian ${n.number}: ${node.outcomes[n.number - 1]?.statement ?? ""}` : null}
                updatedLabel={formatDateTime(n.updatedAt)}
              />
            ))}
          </div>
        ) : (
          <EmptyState icon={StickyNote}>
            Belum ada catatan. Blok jawaban tutor di sesi belajar bisa dijadikan catatan.
          </EmptyState>
        )}
      </Section>

      <Section icon={AlertTriangle} title="Kesalahan yang pernah dibuat" count={activeMistakes.length || undefined}>
        <div className="space-y-3">
          {activeMistakes.length ? (
            <ul className="space-y-2">
              {activeMistakes.map((m) => (
                <li key={m.id}>
                  <details className="group rounded-xl border border-orange-500/30 bg-orange-500/5 px-3 py-2 text-sm">
                    <summary className="flex cursor-pointer list-none items-start gap-2 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                      <span className="min-w-0 flex-1">
                        {m.number ? <span className="text-muted-foreground">[Capaian {m.number}] </span> : null}
                        {m.description}
                      </span>
                      <ChevronDown
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <div className="mt-2 space-y-1 pl-6">
                      <p className="flex items-start gap-2 text-muted-foreground">
                        <Lightbulb className="mt-0.5 size-4 shrink-0" />
                        <span>{m.correction}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Aktif · dari {m.source === "uji" ? "uji akhir" : m.source === "review" ? "review" : "sesi belajar"}{" "}
                        · {formatDateTime(m.createdAt)}
                      </p>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={AlertTriangle}>Tidak ada kesalahan aktif.</EmptyState>
          )}
          {resolvedMistakes.length ? (
            <details className="rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                {resolvedMistakes.length} kesalahan sudah teratasi
              </summary>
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
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section icon={Milestone} title="Prasyarat" count={prereqs.length} collapsible>
          {prereqs.length ? (
            <NodeLinks nodes={prereqs} withStatus />
          ) : (
            <EmptyState icon={Milestone}>Tidak ada prasyarat.</EmptyState>
          )}
        </Section>
        <Section icon={CornerDownRight} title="Menjadi prasyarat untuk" count={dependents.length} collapsible>
          {dependents.length ? (
            <NodeLinks nodes={dependents} withStatus />
          ) : (
            <EmptyState icon={CornerDownRight}>Tidak ada.</EmptyState>
          )}
        </Section>
        <Section icon={ClipboardCheck} title="Riwayat uji akhir" count={tests.length} collapsible>
          {tests.length ? (
            <ol className="space-y-2 text-sm">
              {tests.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/uji/${t.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 hover:bg-muted/50"
                  >
                    <span className="text-muted-foreground">{formatDateTime(t.finishedAt ?? t.createdAt)}</span>
                    <span className="font-medium tabular-nums">
                      {t.state === "berlangsung" ? "Berlangsung" : `${t.passed}/${t.total} lulus`}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon={ClipboardCheck}>Belum pernah uji akhir.</EmptyState>
          )}
        </Section>
        <Section icon={History} title="Riwayat status" count={history.length} collapsible>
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
            <EmptyState icon={History}>Belum ada perubahan.</EmptyState>
          )}
        </Section>
      </div>

      {locked ? null : (
        <MobileActionBar>
          <Button asChild className="flex-1">
            <Link href={learnHref}>
              <MessageSquare />
              {learnLabel}
            </Link>
          </Button>
          <Button asChild variant="outline" className="flex-1">
            <Link href={testHref}>
              <ClipboardCheck />
              {testLabel}
            </Link>
          </Button>
        </MobileActionBar>
      )}
    </div>
  );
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
