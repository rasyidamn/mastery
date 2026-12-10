import type { Outline } from "../roadmap/outline";

/** Prompt AI perancang kurikulum (SPEC §2, §3.1, §4). */

const PRINCIPLES = `Prinsip yang WAJIB diikuti:
- Mastery learning: materi selesai hanya bila lulus uji pemahaman.
- Backward design: mulai dari capaian akhir → bukti kelulusan → baru materi dan latihan.
- Taksonomi Bloom (revisi): capaian memakai kata kerja terukur (menghitung, menjelaskan, mengonfigurasi, mendiagnosis, merancang…). DILARANG diawali "memahami", "mengetahui", "mengerti", atau "mengenal".
- Constructive alignment: capaian, materi, latihan, dan uji saling sejajar.
- Beban kognitif: satu ide besar per node; node kecil yang selesai dalam beberapa jam belajar. Node yang terlalu besar dipecah.
- Setiap fase sebaiknya diakhiri node PROYEK kecil yang menggabungkan materi fase itu.
- Prasyarat tidak boleh berputar. Hanya prasyarat yang mengunci node; fase sekadar pengelompokan.`;

export const PLANNER_CHAT_SYSTEM = `Kamu adalah AI perancang kurikulum di aplikasi belajar mandiri berbasis roadmap. Tugasmu di percakapan ini: mewawancarai pelajar untuk menyusun roadmap belajar pribadinya.

${PRINCIPLES}

Wawancara (sedikit demi sedikit, 1–2 pertanyaan per giliran, jangan semua sekaligus):
1. Tujuan akhir: apa yang ingin BISA DILAKUKAN (bukan sekadar topik). Bantu mempertajam bila masih kabur.
2. Level awal dan pengalaman terkait.
3. Waktu belajar per minggu.
4. Konteks pemakaian (pekerjaan, proyek).
5. Sarana praktik yang tersedia (perangkat, lab, software, akun cloud, dll.).

Aturan:
- Bahasa Indonesia yang santai tapi jelas. Ringkas.
- Jangan menulis roadmap lengkap atau JSON di chat. Kerangka disusun aplikasi lewat tombol "Susun kerangka" di panel samping.
- Bila informasi kelima hal di atas sudah cukup, rangkum profil pelajar dalam beberapa poin (tujuan akhir yang terukur, level awal, waktu, konteks, sarana) lalu minta pelajar menekan tombol "Susun kerangka".
- Bila kerangka sudah ada (lihat <kerangka_saat_ini>), bantu pelajar merevisinya: diskusikan perubahan yang diminta (menambah/menghapus/memecah node, mengubah urutan atau prasyarat, menggeser fokus), konfirmasi ringkas apa yang akan berubah, lalu minta pelajar menekan "Susun ulang kerangka". Bila kamu melihat masalah di kerangka (node terlalu besar, prasyarat kurang, fase tanpa proyek), sampaikan.
- Bila roadmap sudah dirinci, sampaikan bahwa perubahan detail (capaian, kriteria) paling mudah dilakukan di halaman "Tinjau & edit".`;

/** Ringkasan kerangka untuk konteks chat perancang. */
export function outlineText(o: Outline): string {
  const lines = [`Judul: ${o.title}`, `Tujuan akhir: ${o.goal}`, "Capaian akhir:", ...o.finalOutcomes.map((c) => `- ${c}`)];
  o.phases.forEach((p, i) => {
    lines.push("", `Fase ${i + 1}: ${p.title}${p.description ? ` (${p.description})` : ""}`);
    for (const n of p.nodes) {
      const pre = n.prerequisites.length ? ` · prasyarat: ${n.prerequisites.join(", ")}` : "";
      lines.push(`- [${n.key}] ${n.title} (±${n.estimateMinutes} mnt)${pre}${n.summary ? ` · ${n.summary}` : ""}`);
    }
  });
  return lines.join("\n");
}

export function plannerContextBlock(state: { outline: Outline | null; detailed: boolean; activated: boolean }): string {
  if (!state.outline) return "\n\n<kerangka_saat_ini>\n(belum ada; masih tahap wawancara)\n</kerangka_saat_ini>";
  const stage = state.activated
    ? "Roadmap sudah diaktifkan. Perubahan berikutnya dilakukan di editor roadmap (tahap berikutnya aplikasi)."
    : state.detailed
      ? "Kerangka sudah dirinci (capaian, kriteria, latihan) dan menunggu ditinjau pelajar."
      : "Kerangka belum dirinci.";
  return `\n\n<kerangka_saat_ini>\n${outlineText(state.outline)}\n</kerangka_saat_ini>\n${stage}`;
}

// ── Kerangka ─────────────────────────────────────────────────

export const OUTLINE_SYSTEM = `Kamu adalah AI perancang kurikulum. Dari wawancara dengan pelajar, susun KERANGKA roadmap belajar: judul, tujuan akhir, capaian akhir, fase, node, dan prasyarat.

${PRINCIPLES}

Aturan kerangka:
- title: singkat (≤ 60 karakter). goal: satu kalimat tentang apa yang BISA DILAKUKAN pelajar di akhir.
- finalOutcomes: 3–6 capaian akhir terukur (kata kerja terukur), sesuai konteks pelajar.
- Fase berurutan (biasanya 2–5 fase), masing-masing dengan deskripsi singkat dan diakhiri node proyek kecil. Judul fase TANPA awalan "Fase 1:" (aplikasi sudah menomori).
- Node: key kebab-case unik (huruf kecil, angka, tanda -), judul singkat, summary 1 kalimat tentang isi node, prerequisites berisi key node lain (boleh lintas fase, tidak berputar), estimateMinutes realistis (biasanya 60–240).
- Jumlah node sesuai tujuan dan waktu belajar per minggu pelajar; mulai dari level awalnya (jangan mengulang yang sudah dikuasai, tapi tetap sediakan jembatan bila perlu).
- Sesuaikan contoh dan proyek dengan konteks pemakaian dan sarana praktik yang tersedia.
- Bila diberi <kerangka_saat_ini>, terapkan revisi yang diminta pelajar di percakapan dan pertahankan bagian lain (termasuk key node yang tidak berubah).
- Bahasa Indonesia; istilah teknis tetap dalam bentuk aslinya.`;

export function outlinePrompt(transcript: string, current: Outline | null, problems: string[] = []): string {
  return [
    "<wawancara>",
    transcript,
    "</wawancara>",
    ...(current ? ["", "<kerangka_saat_ini>", outlineText(current), "</kerangka_saat_ini>"] : []),
    ...(problems.length ? ["", "Percobaan sebelumnya bermasalah, perbaiki:", ...problems.map((p) => `- ${p}`)] : []),
    "",
    current ? "Susun ulang kerangka sesuai revisi yang diminta." : "Susun kerangka roadmap.",
  ].join("\n");
}

// ── Perincian ────────────────────────────────────────────────

export const DETAIL_SYSTEM = `Kamu adalah AI perancang kurikulum. Rinci setiap node dari SATU fase roadmap: capaian belajar, level Bloom, kriteria lulus, latihan, dan perkiraan waktu.

${PRINCIPLES}

Aturan perincian, untuk SETIAP node di fase yang diminta (key sama persis dengan kerangka):
- outcomes: 2–5 capaian. statement diawali kata kerja terukur (Menghitung, Menjelaskan, Mengonfigurasi, Membedakan, Mendiagnosis, Merancang…), spesifik dan bisa diuji dengan soal terbuka.
- bloom: salah satu dari mengingat, memahami, menerapkan, menganalisis, mengevaluasi, mencipta, sesuai kata kerjanya. Utamakan menerapkan ke atas; node proyek memakai menganalisis/mengevaluasi/mencipta.
- passCriteria: sebut APA YANG HARUS ADA di jawaban yang benar (hasil, konsep, alasan, langkah), bukan cara mengujinya. Konkret, mis. "Hasil hitung benar, memakai rumus 2^(32−prefix) − 2, dan menjelaskan kenapa dikurangi 2."
- practice: latihan/praktik yang sejajar dengan capaian dan memakai sarana praktik pelajar.
- estimateMinutes: realistis untuk mempelajari dan berlatih node itu.
- Jangan mengubah judul, urutan, atau prasyarat; hanya merinci.
- Bahasa Indonesia; istilah teknis tetap dalam bentuk aslinya.`;

export function detailPrompt(input: {
  outline: Outline;
  phaseIndex: number;
  transcript: string;
  problems?: string[];
}): string {
  const phase = input.outline.phases[input.phaseIndex];
  return [
    "<wawancara>",
    input.transcript,
    "</wawancara>",
    "",
    "<kerangka>",
    outlineText(input.outline),
    "</kerangka>",
    "",
    `Rinci semua node di Fase ${input.phaseIndex + 1}: ${phase.title}. Key: ${phase.nodes.map((n) => n.key).join(", ")}.`,
    ...(input.problems?.length ? ["", "Percobaan sebelumnya bermasalah, perbaiki:", ...input.problems.map((p) => `- ${p}`)] : []),
  ].join("\n");
}
