import type { Metadata } from "next";

import { ChatShell } from "@/components/chat/chat-shell";
import { ChatView, type Suggestion } from "@/components/chat/chat-view";
import { getAIStatus } from "@/lib/ai";

export const metadata: Metadata = { title: "Roadmap baru" };

const SUGGESTIONS: Suggestion[] = [
  {
    title: "Untuk pekerjaan",
    detail: "Kemampuan yang dibutuhkan di kantor",
    prompt: "Saya ingin bisa menangani tugas di pekerjaan saya, yaitu ",
  },
  {
    title: "Untuk proyek",
    detail: "Membangun sesuatu yang spesifik",
    prompt: "Saya ingin bisa membuat proyek ini sendiri: ",
  },
  {
    title: "Ganti bidang",
    detail: "Mulai dari dasar di bidang baru",
    prompt: "Saya ingin pindah ke bidang ",
  },
  {
    title: "Sertifikasi",
    detail: "Persiapan ujian sertifikasi",
    prompt: "Saya ingin lulus sertifikasi ",
  },
];

/** Pembuat roadmap AI (SPEC §4): wawancara dimulai di sini; setelah pesan pertama URL menjadi /perancang/<id>. */
export default function NewRoadmapPage() {
  const status = getAIStatus("perancang");
  return (
    <ChatShell header={<h1 className="text-sm font-medium sm:text-base">Roadmap baru</h1>}>
      <ChatView
        kind="perancang"
        key="perancang-baru"
        sessionId={null}
        nodeTitle="Apa yang ingin kamu kuasai?"
        initialMessages={[]}
        suggestions={SUGGESTIONS}
        aiProblem={status.ok ? null : status.errors.join("; ")}
      />
    </ChatShell>
  );
}
