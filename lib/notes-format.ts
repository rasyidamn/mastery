/** Catatan node sebagai teks (untuk konteks AI), urut sesuai input. */
export type NoteForText = {
  title: string;
  /** Nomor capaian (1-based), null = umum. */
  number: number | null;
  content: string;
};

export function notesToText(notes: NoteForText[]): string {
  return notes
    .filter((n) => n.content.trim())
    .map((n) => `### ${n.title.trim() || "Catatan"}${n.number ? ` (Capaian ${n.number})` : ""}\n\n${n.content.trim()}`)
    .join("\n\n");
}

/** Nomor capaian usulan AI yang valid (1..count), selain itu null (umum). */
export function validOutcomeNumber(n: number, count: number): number | null {
  return Number.isInteger(n) && n >= 1 && n <= count ? n : null;
}
