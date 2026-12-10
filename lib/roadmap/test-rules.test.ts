import { describe, expect, it } from "vitest";

import { applyResults, decidePass, nodeStatusAfterEdit, nodeStatusAfterTest, outcomesToTest } from "./test-rules";

describe("decidePass", () => {
  it("lulus hanya bila dijawab, tanpa petunjuk, dan penilai setuju", () => {
    expect(decidePass({ answer: "jawaban", hint: null, graderPassed: true })).toBe(true);
    expect(decidePass({ answer: "jawaban", hint: "petunjuk", graderPassed: true })).toBe(false);
    expect(decidePass({ answer: "   ", hint: null, graderPassed: true })).toBe(false);
    expect(decidePass({ answer: null, hint: null, graderPassed: true })).toBe(false);
    expect(decidePass({ answer: "jawaban", hint: null, graderPassed: false })).toBe(false);
  });
});

describe("applyResults", () => {
  it("hasil terbaru berlaku, capaian yang tidak diuji tetap", () => {
    const out = applyResults(
      [
        { id: "a", status: "lulus" },
        { id: "b", status: "belum" },
        { id: "c", status: "lulus" },
      ],
      [
        { outcomeId: "a", passed: false },
        { outcomeId: "b", passed: true },
      ],
    );
    expect(out).toEqual([
      { id: "a", status: "belum" },
      { id: "b", status: "lulus" },
      { id: "c", status: "lulus" },
    ]);
  });
});

describe("nodeStatusAfterTest", () => {
  const all = [{ status: "lulus" as const }, { status: "lulus" as const }];
  const some = [{ status: "lulus" as const }, { status: "belum" as const }];
  it("semua lulus → dikuasai", () => {
    expect(nodeStatusAfterTest("sedang_dipelajari", all)).toBe("dikuasai");
    expect(nodeStatusAfterTest("perlu_diulang", all)).toBe("dikuasai");
  });
  it("belum semua lulus", () => {
    expect(nodeStatusAfterTest("belum_mulai", some)).toBe("sedang_dipelajari");
    expect(nodeStatusAfterTest("sedang_dipelajari", some)).toBe("sedang_dipelajari");
    expect(nodeStatusAfterTest("dikuasai", some)).toBe("perlu_diulang");
    expect(nodeStatusAfterTest("perlu_diulang", some)).toBe("perlu_diulang");
  });
});

describe("outcomesToTest", () => {
  it("hanya yang belum lulus; semua bila sudah lulus semua", () => {
    expect(outcomesToTest([{ status: "lulus" }, { status: "belum" }])).toEqual([{ status: "belum" }]);
    expect(outcomesToTest([{ status: "lulus" }, { status: "lulus" }])).toHaveLength(2);
  });
});

describe("nodeStatusAfterEdit", () => {
  it("belum mulai tetap; lainnya mengikuti aturan uji", () => {
    expect(nodeStatusAfterEdit("belum_mulai", [{ status: "belum" }])).toBe("belum_mulai");
    expect(nodeStatusAfterEdit("dikuasai", [{ status: "lulus" }, { status: "belum" }])).toBe("perlu_diulang");
    expect(nodeStatusAfterEdit("sedang_dipelajari", [{ status: "lulus" }])).toBe("dikuasai");
  });
});
