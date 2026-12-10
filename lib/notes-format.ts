/** Format catatan node sebagai teks (untuk konteks AI). Bagian diurutkan: capaian 1..n, lalu Umum. */
export type NoteForText = {
  number: number;
  title: string;
  content: string;
  aiAdditions: string | null;
};

export function notesToText(sections: NoteForText[]): string {
  return sections
    .filter((s) => s.content.trim() || s.aiAdditions?.trim())
    .map((s) => [`### ${s.title}`, s.content.trim(), s.aiAdditions?.trim() ?? ""].filter(Boolean).join("\n\n"))
    .join("\n\n");
}

/** Judul bagian catatan: "Capaian 2: …" atau "Umum". */
export function sectionTitle(number: number, statement?: string): string {
  return number === 0 ? "Umum" : `Capaian ${number}${statement ? `: ${statement}` : ""}`;
}
