import type { NodeStatus, OutcomeStatus } from "./constants";

/**
 * Keputusan lulus satu capaian (SPEC §6). Penilai AI hanya mengusulkan; aplikasi yang memutuskan:
 * jawaban kosong atau capaian yang sudah menerima petunjuk selalu tidak lulus pada percobaan ini.
 */
export function decidePass(item: { answer: string | null; hint: string | null; graderPassed: boolean }): boolean {
  return !!item.answer?.trim() && !item.hint && item.graderPassed;
}

/** Hasil terbaru yang berlaku (SPEC §7): capaian lulus yang gagal saat diuji ulang kembali menjadi Belum. */
export function applyResults(
  current: { id: string; status: OutcomeStatus }[],
  results: { outcomeId: string; passed: boolean }[],
): { id: string; status: OutcomeStatus }[] {
  const byId = new Map(results.map((r) => [r.outcomeId, r.passed]));
  return current.map((o) => (byId.has(o.id) ? { id: o.id, status: byId.get(o.id) ? "lulus" : "belum" } : o));
}

/**
 * Status node setelah uji akhir (SPEC §7, §10):
 * - semua capaian lulus → Dikuasai;
 * - pernah dikuasai tapi ada yang gagal → Perlu diulang (tidak mengunci ulang node turunannya);
 * - selain itu → Sedang dipelajari.
 */
export function nodeStatusAfterTest(current: NodeStatus, outcomes: { status: OutcomeStatus }[]): NodeStatus {
  if (outcomes.length > 0 && outcomes.every((o) => o.status === "lulus")) return "dikuasai";
  if (current === "dikuasai" || current === "perlu_diulang") return "perlu_diulang";
  return "sedang_dipelajari";
}

/** Capaian yang diuji: yang belum lulus; bila semua sudah lulus, semuanya diuji ulang. */
export function outcomesToTest<T extends { status: OutcomeStatus }>(outcomes: T[]): T[] {
  const pending = outcomes.filter((o) => o.status !== "lulus");
  return pending.length ? pending : outcomes;
}

/**
 * Status node setelah capaiannya diedit (ditambah/dihapus/diubah). Sama dengan setelah uji,
 * kecuali node yang belum mulai tetap Belum mulai.
 */
export function nodeStatusAfterEdit(current: NodeStatus, outcomes: { status: OutcomeStatus }[]): NodeStatus {
  if (current === "belum_mulai") return "belum_mulai";
  return nodeStatusAfterTest(current, outcomes);
}
