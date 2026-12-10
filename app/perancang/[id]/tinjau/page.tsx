import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { RoadmapEditor } from "@/components/roadmap/roadmap-editor";
import { Button } from "@/components/ui/button";
import { getPlanner } from "@/server/queries/planner";

export async function generateMetadata({ params }: PageProps<"/perancang/[id]/tinjau">): Promise<Metadata> {
  const { id } = await params;
  const planner = await getPlanner(id);
  return { title: planner ? `Tinjau: ${planner.title}` : "Draf tidak ditemukan" };
}

/** Langkah 4 pembuat roadmap (SPEC §4): tinjau dan edit sebelum diaktifkan. */
export default async function ReviewDraftPage({ params }: PageProps<"/perancang/[id]/tinjau">) {
  const { id } = await params;
  const planner = await getPlanner(id);
  if (!planner) notFound();
  if (!planner.file) redirect(`/perancang/${planner.id}`);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href={`/perancang/${planner.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Kembali ke wawancara
      </Link>
      <PageHeader
        title="Tinjau & edit roadmap"
        description="AI bisa melewatkan topik atau salah mengurutkan. Periksa judul, urutan, prasyarat, capaian, dan kriteria lulus sebelum mengaktifkan."
        actions={
          planner.roadmapId ? (
            <Button asChild>
              <Link href={`/roadmap/${planner.roadmapId}`}>Buka roadmap</Link>
            </Button>
          ) : undefined
        }
      />
      {planner.roadmapId ? (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">
          Roadmap ini sudah diaktifkan. Perubahan berikutnya dilakukan lewat editor roadmap (tahap 5), atau ekspor JSON, edit, lalu impor.
        </p>
      ) : (
        <RoadmapEditor key={planner.draft.updatedAt.toISOString()} target={{ kind: "draft", sessionId: planner.id }} initial={planner.file} />
      )}
    </div>
  );
}
