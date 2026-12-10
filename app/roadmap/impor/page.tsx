import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ImportForm } from "@/components/roadmap/import-form";

export const metadata: Metadata = { title: "Impor roadmap" };

export default function ImportPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Impor roadmap"
        description="Unggah atau tempel berkas roadmap (JSON). Isinya diperiksa dulu: 2–5 capaian per node, kata kerja terukur, level Bloom, dan prasyarat tidak berputar."
      />
      <ImportForm />
    </div>
  );
}
