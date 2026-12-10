import type { Suggestion } from "@/components/chat/chat-view";

/** Contoh pesan pembuka sesi baru, disesuaikan dengan node. */
export function tutorSuggestions(nodeTitle: string, firstOutcome?: string): Suggestion[] {
  return [
    {
      title: "Mulai dari awal",
      detail: "Belum pernah belajar topik ini",
      prompt: `Saya baru mulai belajar "${nodeTitle}". Ayo mulai.`,
    },
    {
      title: "Cek pemahaman saya dulu",
      detail: "Sudah pernah belajar sedikit",
      prompt: `Saya sudah pernah belajar sedikit tentang "${nodeTitle}". Cek dulu sejauh mana pemahaman saya.`,
    },
    {
      title: "Langsung latihan",
      detail: "Merasa sudah paham materinya",
      prompt: "Saya merasa sudah paham materinya. Beri saya latihan soal untuk node ini.",
    },
    {
      title: "Fokus capaian pertama",
      detail: firstOutcome ?? "Bahas satu capaian dulu",
      prompt: firstOutcome ? `Bantu saya mencapai ini dulu: ${firstOutcome}` : "Bahas capaian pertama dulu.",
    },
  ];
}
