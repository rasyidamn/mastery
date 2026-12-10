"use client";

import { ArrowDown, ArrowUp, CheckCircle2, Loader2, Plus, Rocket, Save, Trash2, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/roadmap/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { BLOOM_LABELS, BLOOM_LEVELS, MAX_OUTCOMES, MODE_LABELS, NODE_STATUS_LABELS, ROADMAP_MODES } from "@/lib/roadmap/constants";
import { formatEstimate } from "@/lib/roadmap/display";
import { computeEditImpact, hasProgressImpact, type EditableFile, type EditImpact } from "@/lib/roadmap/editable";
import { parseRoadmapFile } from "@/lib/roadmap/format";
import { uniqueKey } from "@/lib/roadmap/outline";
import { cn } from "@/lib/utils";
import { activateDraftAction, saveDraftAction } from "@/server/actions/planner";
import { saveRoadmapEditAction } from "@/server/actions/roadmaps";

type RoadmapFile = EditableFile;
type Phase = RoadmapFile["roadmap"]["phases"][number];

/** draft = draf pembuat roadmap (simpan & aktifkan); roadmap = roadmap aktif (simpan perubahan). */
export type EditorTarget = { kind: "draft"; sessionId: string } | { kind: "roadmap"; roadmapId: string };
type Node = Phase["nodes"][number];
type Outcome = Node["outcomes"][number];

const input =
  "w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";
const area = cn(input, "field-sizing-content min-h-16 leading-6");

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Editor roadmap: tinjau draf dari pembuat roadmap (SPEC §4 langkah 4) atau edit roadmap aktif (SPEC §11).
 * Ubah judul, urutan, prasyarat, capaian, kriteria, tambah/hapus fase dan node. Validasi sama dengan impor,
 * dijalankan langsung saat mengetik. Untuk roadmap aktif, dampak terhadap progres ditampilkan sebelum disimpan.
 */
export function RoadmapEditor({ target, initial }: { target: EditorTarget; initial: RoadmapFile }) {
  const router = useRouter();
  const [file, setFile] = useState<RoadmapFile>(initial);
  const [dirty, setDirty] = useState(false);
  const [saving, startSave] = useTransition();
  const [activating, startActivate] = useTransition();
  const [serverErrors, setServerErrors] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState<EditImpact | null>(null);
  const isRoadmap = target.kind === "roadmap";

  const check = useMemo(() => parseRoadmapFile(file), [file]);
  const errors = check.ok ? [] : check.errors;
  const r = file.roadmap;
  const allNodes = r.phases.flatMap((p) => p.nodes);
  const totalMinutes = allNodes.reduce((n, x) => n + (x.estimateMinutes ?? 0), 0);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (fn: (draft: RoadmapFile["roadmap"]) => RoadmapFile["roadmap"]) => {
    setFile((f) => ({ ...f, roadmap: fn(f.roadmap) }));
    setDirty(true);
    setServerErrors(null);
  };
  const setPhases = (fn: (phases: Phase[]) => Phase[]) => update((rm) => ({ ...rm, phases: fn(rm.phases) }));
  const setPhase = (pi: number, fn: (p: Phase) => Phase) => setPhases((ps) => ps.map((p, i) => (i === pi ? fn(p) : p)));
  const setNode = (pi: number, ni: number, fn: (n: Node) => Node) =>
    setPhase(pi, (p) => ({ ...p, nodes: p.nodes.map((n, i) => (i === ni ? fn(n) : n)) }));
  const setOutcome = (pi: number, ni: number, oi: number, patch: Partial<Outcome>) =>
    setNode(pi, ni, (n) => ({ ...n, outcomes: n.outcomes.map((o, i) => (i === oi ? { ...o, ...patch } : o)) }));

  /** Ganti key node dan semua rujukan prasyaratnya. */
  const renameKey = (oldKey: string, newKey: string) =>
    setPhases((ps) =>
      ps.map((p) => ({
        ...p,
        nodes: p.nodes.map((n) => ({
          ...n,
          key: n.key === oldKey ? newKey : n.key,
          prerequisites: n.prerequisites.map((k) => (k === oldKey ? newKey : k)),
        })),
      })),
    );

  const removeNode = (pi: number, ni: number) => {
    const key = r.phases[pi].nodes[ni].key;
    setPhases((ps) =>
      ps.map((p, i) => ({
        ...p,
        nodes: p.nodes
          .filter((_, j) => !(i === pi && j === ni))
          .map((n) => ({ ...n, prerequisites: n.prerequisites.filter((k) => k !== key) })),
      })),
    );
  };

  const addNode = (pi: number) => {
    const key = uniqueKey("node baru", new Set(allNodes.map((n) => n.key)));
    setPhase(pi, (p) => ({
      ...p,
      nodes: [
        ...p.nodes,
        {
          key,
          title: "Node baru",
          summary: "",
          practice: "",
          estimateMinutes: 60,
          prerequisites: [],
          outcomes: [
            { statement: "", bloom: "menerapkan", passCriteria: "" },
            { statement: "", bloom: "menerapkan", passCriteria: "" },
          ],
        },
      ],
    }));
  };

  const moveNodeToPhase = (pi: number, ni: number, target: number) =>
    setPhases((ps) => {
      const node = ps[pi].nodes[ni];
      return ps.map((p, i) => {
        if (i === pi) return { ...p, nodes: p.nodes.filter((_, j) => j !== ni) };
        if (i === target) return { ...p, nodes: [...p.nodes, node] };
        return p;
      });
    });

  const save = () =>
    startSave(async () => {
      if (target.kind !== "draft") return;
      const res = await saveDraftAction(target.sessionId, file);
      if (!res.ok) return void toast.error(res.error);
      setDirty(false);
      toast.success("Draf disimpan.");
    });

  const saveRoadmap = () =>
    startActivate(async () => {
      if (target.kind !== "roadmap") return;
      setConfirm(null);
      const res = await saveRoadmapEditAction(target.roadmapId, file);
      if (!res.ok) {
        toast.error(res.error);
        setServerErrors("errors" in res && res.errors ? res.errors : null);
        return;
      }
      setDirty(false);
      const { reset, statusChanges } = res.data;
      toast.success(
        ["Perubahan disimpan.", reset ? `${reset} capaian kembali Belum.` : null, statusChanges ? `${statusChanges} status node berubah.` : null]
          .filter(Boolean)
          .join(" "),
      );
      router.push(`/roadmap/${target.roadmapId}`);
      router.refresh();
    });

  const requestSaveRoadmap = () => {
    const impact = computeEditImpact(initial, file);
    if (hasProgressImpact(impact) || impact.removedNodes.length) setConfirm(impact);
    else saveRoadmap();
  };

  const activate = () =>
    startActivate(async () => {
      if (target.kind !== "draft") return;
      const res = await activateDraftAction(target.sessionId, file);
      if (!res.ok) {
        toast.error(res.error);
        setServerErrors("errors" in res && res.errors ? res.errors : null);
        return;
      }
      setDirty(false);
      toast.success("Roadmap diaktifkan.");
      router.push(`/roadmap/${res.data.roadmapId}`);
    });

  const busy = saving || activating;

  return (
    <div className="space-y-6 pb-28">
      <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
        <Field label="Judul roadmap">
          <input className={input} value={r.title} onChange={(e) => update((rm) => ({ ...rm, title: e.target.value }))} />
        </Field>
        <Field label="Tujuan akhir">
          <textarea className={area} value={r.goal} onChange={(e) => update((rm) => ({ ...rm, goal: e.target.value }))} />
        </Field>
        <Field label="Capaian akhir (satu per baris)">
          <textarea
            className={area}
            value={r.finalOutcomes.join("\n")}
            onChange={(e) => update((rm) => ({ ...rm, finalOutcomes: e.target.value.split("\n") }))}
            onBlur={() => update((rm) => ({ ...rm, finalOutcomes: rm.finalOutcomes.map((s) => s.trim()).filter(Boolean) }))}
          />
        </Field>
        <Field label="Mode">
          <select
            className={cn(input, "sm:w-60")}
            value={r.mode}
            onChange={(e) => update((rm) => ({ ...rm, mode: e.target.value as typeof rm.mode }))}
          >
            {ROADMAP_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-muted-foreground">
          {r.phases.length} fase · {allNodes.length} node · {allNodes.reduce((n, x) => n + x.outcomes.length, 0)} capaian · ±
          {formatEstimate(totalMinutes) ?? "0 mnt"} total
        </p>
      </section>

      {r.phases.map((phase, pi) => (
        <section key={pi} className="space-y-3 rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-start gap-2">
            <span className="pt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Fase {pi + 1}</span>
            <input
              className={cn(input, "min-w-0 flex-1 font-medium")}
              value={phase.title}
              aria-label={`Judul fase ${pi + 1}`}
              onChange={(e) => setPhase(pi, (p) => ({ ...p, title: e.target.value }))}
            />
            <div className="flex gap-1">
              <IconButton label="Naikkan fase" disabled={pi === 0} onClick={() => setPhases((ps) => move(ps, pi, pi - 1))}>
                <ArrowUp />
              </IconButton>
              <IconButton
                label="Turunkan fase"
                disabled={pi === r.phases.length - 1}
                onClick={() => setPhases((ps) => move(ps, pi, pi + 1))}
              >
                <ArrowDown />
              </IconButton>
              <IconButton
                label="Hapus fase"
                disabled={r.phases.length === 1}
                onClick={() => {
                  if (phase.nodes.length && !window.confirm(`Hapus fase "${phase.title}" beserta ${phase.nodes.length} node-nya?`)) return;
                  const keys = new Set(phase.nodes.map((n) => n.key));
                  setPhases((ps) =>
                    ps
                      .filter((_, i) => i !== pi)
                      .map((p) => ({
                        ...p,
                        nodes: p.nodes.map((n) => ({ ...n, prerequisites: n.prerequisites.filter((k) => !keys.has(k)) })),
                      })),
                  );
                }}
              >
                <Trash2 />
              </IconButton>
            </div>
          </div>
          <textarea
            className={area}
            placeholder="Deskripsi fase (opsional)"
            aria-label={`Deskripsi fase ${pi + 1}`}
            value={phase.description}
            onChange={(e) => setPhase(pi, (p) => ({ ...p, description: e.target.value }))}
          />

          <ol className="space-y-2">
            {phase.nodes.map((node, ni) => {
              const nodeErrors = check.ok ? [] : check.errors.filter((e) => e.includes(`(${node.key})`));
              return (
                <li key={node.id ?? `baru-${pi}-${ni}`}>
                  <details className="group rounded-xl border bg-card" open={nodeErrors.length > 0 ? true : undefined}>
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="text-muted-foreground transition-transform group-open:rotate-90">›</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{node.title || "(tanpa judul)"}</span>
                      {isRoadmap && node.status && node.status !== "belum_mulai" ? (
                        <span className="hidden sm:inline-flex">
                          <StatusBadge status={node.status} />
                        </span>
                      ) : null}
                      {nodeErrors.length ? (
                        <TriangleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-label="Ada masalah" />
                      ) : null}
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {node.outcomes.length} capaian · {formatEstimate(node.estimateMinutes ?? null) ?? "-"}
                      </span>
                    </summary>
                    <div className="space-y-3 border-t p-3">
                      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
                        <Field label="Judul node">
                          <input
                            className={input}
                            value={node.title}
                            onChange={(e) => setNode(pi, ni, (n) => ({ ...n, title: e.target.value }))}
                          />
                        </Field>
                        <Field label="Key">
                          <input
                            className={cn(input, "font-mono")}
                            value={node.key}
                            onChange={(e) => renameKey(node.key, e.target.value.toLowerCase().replace(/\s+/g, "-"))}
                          />
                        </Field>
                      </div>
                      <Field label="Ringkasan">
                        <textarea
                          className={area}
                          value={node.summary}
                          onChange={(e) => setNode(pi, ni, (n) => ({ ...n, summary: e.target.value }))}
                        />
                      </Field>

                      <div className="space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">Capaian belajar (2–5)</p>
                        {node.outcomes.map((o, oi) => (
                          <div key={o.id ?? `baru-${oi}`} className="space-y-2 rounded-lg border p-2.5">
                            {isRoadmap && o.status === "lulus" ? (
                              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                                Lulus · mengubah pernyataan, Bloom, atau kriteria membuat capaian ini kembali Belum.
                              </p>
                            ) : null}
                            <div className="flex flex-wrap gap-2">
                              <input
                                className={cn(input, "min-w-0 flex-1")}
                                placeholder="Kata kerja terukur, mis. Menghitung jumlah host…"
                                aria-label={`Capaian ${oi + 1}`}
                                value={o.statement}
                                onChange={(e) => setOutcome(pi, ni, oi, { statement: e.target.value })}
                              />
                              <select
                                className={cn(input, "w-auto")}
                                aria-label={`Level Bloom capaian ${oi + 1}`}
                                value={o.bloom}
                                onChange={(e) => setOutcome(pi, ni, oi, { bloom: e.target.value as Outcome["bloom"] })}
                              >
                                {BLOOM_LEVELS.map((b) => (
                                  <option key={b} value={b}>
                                    {BLOOM_LABELS[b]}
                                  </option>
                                ))}
                              </select>
                              <IconButton
                                label={`Hapus capaian ${oi + 1}`}
                                onClick={() => setNode(pi, ni, (n) => ({ ...n, outcomes: n.outcomes.filter((_, i) => i !== oi) }))}
                              >
                                <Trash2 />
                              </IconButton>
                            </div>
                            <textarea
                              className={area}
                              placeholder="Kriteria lulus: apa yang harus ada di jawaban yang benar"
                              aria-label={`Kriteria lulus capaian ${oi + 1}`}
                              value={o.passCriteria}
                              onChange={(e) => setOutcome(pi, ni, oi, { passCriteria: e.target.value })}
                            />
                          </div>
                        ))}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={node.outcomes.length >= MAX_OUTCOMES}
                          onClick={() =>
                            setNode(pi, ni, (n) => ({
                              ...n,
                              outcomes: [...n.outcomes, { statement: "", bloom: "menerapkan", passCriteria: "" }],
                            }))
                          }
                        >
                          <Plus />
                          Capaian
                        </Button>
                      </div>

                      <Field label="Latihan / praktik">
                        <textarea
                          className={area}
                          value={node.practice}
                          onChange={(e) => setNode(pi, ni, (n) => ({ ...n, practice: e.target.value }))}
                        />
                      </Field>

                      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                        <Field label="Perkiraan (menit)">
                          <input
                            type="number"
                            min={1}
                            className={input}
                            value={node.estimateMinutes ?? ""}
                            onChange={(e) =>
                              setNode(pi, ni, (n) => ({ ...n, estimateMinutes: e.target.value ? Number(e.target.value) : null }))
                            }
                          />
                        </Field>
                        <Field label="Prasyarat" group>
                          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border p-2">
                            {allNodes
                              .filter((other) => other.key !== node.key)
                              .map((other) => {
                                const on = node.prerequisites.includes(other.key);
                                return (
                                  <button
                                    key={other.key}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() =>
                                      setNode(pi, ni, (n) => ({
                                        ...n,
                                        prerequisites: on ? n.prerequisites.filter((k) => k !== other.key) : [...n.prerequisites, other.key],
                                      }))
                                    }
                                    className={cn(
                                      "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                                      on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted",
                                    )}
                                  >
                                    {other.title || other.key}
                                  </button>
                                );
                              })}
                          </div>
                        </Field>
                      </div>

                      {nodeErrors.length ? (
                        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-700 dark:text-amber-400">
                          {nodeErrors.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </ul>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                        <IconButton label="Naikkan node" disabled={ni === 0} onClick={() => setPhase(pi, (p) => ({ ...p, nodes: move(p.nodes, ni, ni - 1) }))}>
                          <ArrowUp />
                        </IconButton>
                        <IconButton
                          label="Turunkan node"
                          disabled={ni === phase.nodes.length - 1}
                          onClick={() => setPhase(pi, (p) => ({ ...p, nodes: move(p.nodes, ni, ni + 1) }))}
                        >
                          <ArrowDown />
                        </IconButton>
                        {r.phases.length > 1 ? (
                          <select
                            className={cn(input, "w-auto py-1.5 text-xs")}
                            aria-label="Pindah ke fase"
                            value=""
                            onChange={(e) => e.target.value && moveNodeToPhase(pi, ni, Number(e.target.value))}
                          >
                            <option value="">Pindah ke fase…</option>
                            {r.phases.map((p, i) =>
                              i === pi ? null : (
                                <option key={i} value={i}>
                                  Fase {i + 1}: {p.title}
                                </option>
                              ),
                            )}
                          </select>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="ml-auto text-destructive"
                          onClick={() => {
                            if (window.confirm(`Hapus node "${node.title}"?`)) removeNode(pi, ni);
                          }}
                        >
                          <Trash2 />
                          Hapus node
                        </Button>
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
          <Button variant="outline" size="sm" onClick={() => addNode(pi)}>
            <Plus />
            Node
          </Button>
        </section>
      ))}

      <Button
        variant="outline"
        onClick={() => setPhases((ps) => [...ps, { title: `Fase ${ps.length + 1}`, description: "", nodes: [] }])}
      >
        <Plus />
        Fase
      </Button>

      {errors.length || serverErrors?.length ? (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <TriangleAlert className="text-amber-600 dark:text-amber-400" />
          <AlertTitle>Perlu diperbaiki sebelum diaktifkan ({(serverErrors ?? errors).length})</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {(serverErrors ?? errors).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Perubahan ini memengaruhi progres</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {confirm?.removedNodes.length ? (
                  <div>
                    <p className="font-medium text-foreground">Node dihapus (sesi, uji, dan catatannya ikut terhapus):</p>
                    <ul className="list-disc pl-5">
                      {confirm.removedNodes.map((n) => (
                        <li key={n.title}>
                          {n.title} · {NODE_STATUS_LABELS[n.status]}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {confirm?.removedOutcomes ? (
                  <p>{confirm.removedOutcomes} capaian dihapus beserta bukti ujinya.</p>
                ) : null}
                {confirm?.resetOutcomes.length ? (
                  <div>
                    <p className="font-medium text-foreground">Capaian lulus yang diubah kembali Belum:</p>
                    <ul className="list-disc pl-5">
                      {confirm.resetOutcomes.map((o) => (
                        <li key={o.node + o.statement}>
                          {o.node}: {o.statement}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {confirm?.nodesWithNewOutcomes.length ? (
                  <p>
                    Node yang sudah dikuasai mendapat capaian baru dan menjadi Perlu diulang:{" "}
                    {confirm.nodesWithNewOutcomes.join(", ")}.
                  </p>
                ) : null}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Kembali mengedit</AlertDialogCancel>
            <AlertDialogAction onClick={saveRoadmap}>Simpan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/90 backdrop-blur md:left-(--sidebar-width)">
        <div className="mx-auto flex max-w-4xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {errors.length ? (
              <>
                <TriangleAlert className="size-4 text-amber-600 dark:text-amber-400" />
                {errors.length} hal perlu diperbaiki
              </>
            ) : (
              <>
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                {isRoadmap ? "Valid" : "Siap diaktifkan"}
              </>
            )}
            {dirty ? " · belum disimpan" : ""}
          </p>
          {isRoadmap ? (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => router.back()} disabled={busy}>
                Batal
              </Button>
              <Button onClick={requestSaveRoadmap} disabled={busy || !dirty || errors.length > 0}>
                {activating ? <Loader2 className="animate-spin" /> : <Save />}
                Simpan perubahan
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button variant="outline" onClick={save} disabled={busy || !dirty}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />}
                Simpan draf
              </Button>
              <Button onClick={activate} disabled={busy || errors.length > 0}>
                {activating ? <Loader2 className="animate-spin" /> : <Rocket />}
                Aktifkan roadmap
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Label + isian. `group`: berisi beberapa tombol, jadi memakai div (label akan meneruskan klik ke tombol pertama). */
function Field({ label, children, group }: { label: string; children: React.ReactNode; group?: boolean }) {
  if (group) {
    return (
      <div role="group" aria-label={label} className="space-y-1">
        <span className="block text-xs font-medium text-muted-foreground">{label}</span>
        {children}
      </div>
    );
  }
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function IconButton({
  label,
  children,
  onClick,
  disabled,
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      {children}
    </Button>
  );
}
