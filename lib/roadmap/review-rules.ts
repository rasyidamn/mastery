import type { NodeStatus } from "./constants";

/**
 * Jadwal mengulang materi (SPEC §10). Aturan murni; aplikasi yang menerapkan.
 *
 * - Node yang menjadi Dikuasai dijadwalkan review setelah `reviewIntervalDays` (awal 14 hari).
 * - Saat jatuh tempo, node berubah menjadi Perlu diulang (interval tetap).
 * - Lulus review / uji ulang dari Perlu diulang → Dikuasai lagi, interval berlipat (maks. 180 hari).
 * - Gagal (review atau uji akhir) → interval dihapus, sehingga jadwal berikutnya mulai lagi dari 14 hari.
 */
export const REVIEW_FIRST_DAYS = 14;
export const REVIEW_MAX_DAYS = 180;
const DAY_MS = 24 * 3600 * 1000;

export type ReviewFields = { reviewIntervalDays: number | null; reviewDueAt: Date | null };

/** Jadwal baru saat node menjadi Dikuasai. */
export function scheduleOnMastered(from: NodeStatus, interval: number | null, now: Date): ReviewFields {
  const days = from === "perlu_diulang" && interval ? Math.min(interval * 2, REVIEW_MAX_DAYS) : (interval ?? REVIEW_FIRST_DAYS);
  return { reviewIntervalDays: days, reviewDueAt: new Date(now.getTime() + days * DAY_MS) };
}

/**
 * Perubahan kolom jadwal untuk setiap perubahan status (uji akhir, ubah manual, edit roadmap).
 * Kembali `{}` bila jadwal tidak perlu berubah.
 */
export function reviewFieldsForTransition(
  from: NodeStatus,
  to: NodeStatus,
  interval: number | null,
  now: Date,
): Partial<ReviewFields> {
  if (from === to) return {};
  if (to === "dikuasai") return scheduleOnMastered(from, interval, now);
  // Turun dari Dikuasai karena gagal/diubah: mulai jadwal dari awal; tidak ada review terjadwal.
  if (from === "dikuasai") return { reviewIntervalDays: null, reviewDueAt: null };
  return {};
}

/** Node Dikuasai yang jadwal review-nya sudah tiba. */
export function isReviewDue(status: NodeStatus, dueAt: Date | null, now: Date): boolean {
  return status === "dikuasai" && dueAt !== null && dueAt.getTime() <= now.getTime();
}

/** Capaian yang ditanyakan di review: yang paling lama tidak diuji/direview (belum pernah = paling dulu). */
export function pickReviewOutcome<T extends { position: number; lastCheckedAt: Date | null }>(outcomes: T[]): T | null {
  if (!outcomes.length) return null;
  return outcomes.toSorted((a, b) => {
    const ta = a.lastCheckedAt?.getTime() ?? -Infinity;
    const tb = b.lastCheckedAt?.getTime() ?? -Infinity;
    return ta - tb || a.position - b.position;
  })[0];
}

/** Bisa direview: Perlu diulang dan semua capaian masih lulus (bila ada yang belum, jalannya uji akhir). */
export function canReview(status: NodeStatus, outcomes: { status: "belum" | "lulus" }[]): boolean {
  return status === "perlu_diulang" && outcomes.length > 0 && outcomes.every((o) => o.status === "lulus");
}
