import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { RoadmapEditor } from "@/components/roadmap/roadmap-editor";
import { toEditableFile } from "@/lib/roadmap/editable";
import { getRoadmap } from "@/server/queries/roadmaps";

export async function generateMetadata({ params }: PageProps<"/roadmap/[id]/edit">): Promise<Metadata> {
  const { id } = await params;
  const roadmap = await getRoadmap(id);
  return { title: roadmap ? `Edit: ${roadmap.title}` : "Roadmap tidak ditemukan" };
}

/** Editor roadmap aktif (SPEC §11): progres tetap melekat pada node & capaian yang dipertahankan. */
export default async function EditRoadmapPage({ params }: PageProps<"/roadmap/[id]/edit">) {
  const { id } = await params;
  const roadmap = await getRoadmap(id);
  if (!roadmap) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href={`/roadmap/${roadmap.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        {roadmap.title}
      </Link>
      <PageHeader
        title="Edit roadmap"
        description="Mengubah judul, key, urutan, fase, atau prasyarat tidak menghapus progres. Menghapus node/capaian ikut menghapus sesi, uji, dan catatannya."
      />
      <RoadmapEditor target={{ kind: "roadmap", roadmapId: roadmap.id }} initial={toEditableFile(roadmap)} />
    </div>
  );
}
