import { ChevronLeft, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { StartTestButton } from "@/components/test/start-test-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getAIStatus } from "@/lib/ai";
import { BLOOM_LABELS } from "@/lib/roadmap/constants";
import { outcomesToTest } from "@/lib/roadmap/test-rules";
import { getOpenTest } from "@/server/queries/learning";
import { getNodeRoadmapId, getRoadmap } from "@/server/queries/roadmaps";

async function load(id: string) {
  const roadmapId = await getNodeRoadmapId(id);
  const roadmap = roadmapId ? await getRoadmap(roadmapId) : null;
  return roadmap?.nodesById[id] ?? null;
}

export async function generateMetadata({ params }: PageProps<"/node/[id]/uji">): Promise<Metadata> {
  const { id } = await params;
  const node = await load(id);
  return { title: node ? `Uji akhir: ${node.title}` : "Node tidak ditemukan" };
}

/** Pembuka uji akhir: aturan dan capaian yang akan diuji (SPEC §6). */
export default async function StartTestPage({ params, searchParams }: PageProps<"/node/[id]/uji">) {
  const [{ id }, { sesi }] = await Promise.all([params, searchParams]);
  const node = await load(id);
  if (!node) notFound();
  const open = await getOpenTest(node.id);
  if (open) redirect(`/uji/${open.id}`);

  const status = getAIStatus("uji");
  const numbered = node.outcomes.map((o, i) => ({ ...o, number: i + 1 }));
  const tested = outcomesToTest(numbered);
  const retestAll = tested.length === numbered.length && numbered.every((o) => o.status === "lulus");
  const sessionId = typeof sesi === "string" ? sesi : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href={sessionId ? `/sesi/${sessionId}` : `/node/${node.id}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        {sessionId ? "Kembali ke sesi" : node.title}
      </Link>
      <PageHeader title="Uji akhir" description={node.title} />

      {node.access.locked ? (
        <Alert>
          <Lock />
          <AlertTitle>Node ini masih terkunci</AlertTitle>
          <AlertDescription>Kuasai dulu prasyaratnya, atau ganti roadmap ke mode bebas.</AlertDescription>
        </Alert>
      ) : (
        <>
          <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
            <h2 className="font-semibold">Aturan</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
              <li>Satu soal terbuka untuk setiap capaian, sesuai level Bloom-nya. Jawab dengan kata-katamu sendiri.</li>
              <li>
                Penilaian <strong className="text-foreground">ketat</strong> berdasarkan kriteria lulus, oleh penilai yang
                terpisah dari tutor dan tidak melihat riwayat chat. Jawaban sebagian dianggap belum lulus.
              </li>
              <li>
                Boleh minta petunjuk, tetapi capaian itu otomatis <strong className="text-foreground">tidak lulus</strong> pada
                percobaan ini.
              </li>
              <li>Jawaban tersimpan otomatis. Uji bisa diulang kapan saja dengan soal yang berbeda.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              {retestAll ? "Semua capaian sudah lulus: diuji ulang semuanya" : `Capaian yang diuji (${tested.length})`}
            </h2>
            <ol className="space-y-2">
              {tested.map((o) => (
                <li key={o.id} className="rounded-xl border p-3 text-sm">
                  <span className="text-muted-foreground">{o.number}. </span>
                  {o.statement}
                  <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                    Bloom: {BLOOM_LABELS[o.bloom]}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {status.ok ? (
            <StartTestButton nodeId={node.id} sessionId={sessionId} />
          ) : (
            <Alert variant="destructive">
              <AlertTitle>AI belum siap</AlertTitle>
              <AlertDescription>{status.errors.join("; ")}</AlertDescription>
            </Alert>
          )}
        </>
      )}
    </div>
  );
}
