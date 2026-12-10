import { describe, expect, it } from "vitest";

import {
  canReview,
  isReviewDue,
  pickReviewOutcome,
  REVIEW_FIRST_DAYS,
  REVIEW_MAX_DAYS,
  reviewFieldsForTransition,
  scheduleOnMastered,
} from "./review-rules";

const now = new Date("2026-12-10T00:00:00Z");
const days = (d: Date | null) => (d ? Math.round((d.getTime() - now.getTime()) / 86_400_000) : null);

describe("scheduleOnMastered", () => {
  it("pertama kali dikuasai: 14 hari", () => {
    const r = scheduleOnMastered("sedang_dipelajari", null, now);
    expect(r.reviewIntervalDays).toBe(REVIEW_FIRST_DAYS);
    expect(days(r.reviewDueAt)).toBe(14);
  });
  it("lulus lagi setelah jatuh tempo: berlipat, maksimal 180", () => {
    expect(scheduleOnMastered("perlu_diulang", 14, now).reviewIntervalDays).toBe(28);
    expect(scheduleOnMastered("perlu_diulang", 112, now).reviewIntervalDays).toBe(REVIEW_MAX_DAYS);
  });
  it("lulus setelah gagal (interval dihapus): mulai lagi 14", () => {
    expect(scheduleOnMastered("perlu_diulang", null, now).reviewIntervalDays).toBe(14);
  });
});

describe("reviewFieldsForTransition", () => {
  it("turun dari dikuasai: jadwal dihapus", () => {
    expect(reviewFieldsForTransition("dikuasai", "perlu_diulang", 28, now)).toEqual({ reviewIntervalDays: null, reviewDueAt: null });
  });
  it("status sama atau perubahan lain: tidak berubah", () => {
    expect(reviewFieldsForTransition("dikuasai", "dikuasai", 28, now)).toEqual({});
    expect(reviewFieldsForTransition("belum_mulai", "sedang_dipelajari", null, now)).toEqual({});
  });
  it("menjadi dikuasai: dijadwalkan", () => {
    expect(days(reviewFieldsForTransition("perlu_diulang", "dikuasai", 14, now).reviewDueAt ?? null)).toBe(28);
  });
});

describe("isReviewDue / canReview / pickReviewOutcome", () => {
  it("jatuh tempo hanya untuk node dikuasai", () => {
    expect(isReviewDue("dikuasai", new Date(now.getTime() - 1), now)).toBe(true);
    expect(isReviewDue("dikuasai", new Date(now.getTime() + 1), now)).toBe(false);
    expect(isReviewDue("perlu_diulang", new Date(0), now)).toBe(false);
    expect(isReviewDue("dikuasai", null, now)).toBe(false);
  });
  it("review hanya bila semua capaian masih lulus", () => {
    expect(canReview("perlu_diulang", [{ status: "lulus" }, { status: "lulus" }])).toBe(true);
    expect(canReview("perlu_diulang", [{ status: "lulus" }, { status: "belum" }])).toBe(false);
    expect(canReview("dikuasai", [{ status: "lulus" }])).toBe(false);
  });
  it("memilih capaian yang paling lama tidak dicek", () => {
    const o = [
      { id: "a", position: 0, lastCheckedAt: new Date("2026-12-01") },
      { id: "b", position: 1, lastCheckedAt: new Date("2026-11-01") },
      { id: "c", position: 2, lastCheckedAt: new Date("2026-11-20") },
    ];
    expect(pickReviewOutcome(o)?.id).toBe("b");
    expect(pickReviewOutcome([...o, { id: "d", position: 3, lastCheckedAt: null }])?.id).toBe("d");
  });
});
