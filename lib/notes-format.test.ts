import { describe, expect, it } from "vitest";

import { noteFromExcerptPrompt } from "./ai/notes-prompts";
import { notesToText, validOutcomeNumber } from "./notes-format";

describe("notesToText", () => {
  it("menulis judul, nomor capaian, dan isi; catatan kosong dilewati", () => {
    const text = notesToText([
      { title: "Subnet mask", number: 2, content: "- /24 = 255.255.255.0\n" },
      { title: "Kosong", number: null, content: "  " },
      { title: "  ", number: null, content: "Isi umum" },
    ]);
    expect(text).toBe("### Subnet mask (Capaian 2)\n\n- /24 = 255.255.255.0\n\n### Catatan\n\nIsi umum");
  });

  it("menghasilkan string kosong tanpa catatan", () => {
    expect(notesToText([])).toBe("");
  });
});

describe("validOutcomeNumber", () => {
  it("menerima nomor 1..jumlah capaian", () => {
    expect(validOutcomeNumber(1, 3)).toBe(1);
    expect(validOutcomeNumber(3, 3)).toBe(3);
  });

  it("nomor di luar rentang atau 0 menjadi umum (null)", () => {
    expect(validOutcomeNumber(0, 3)).toBeNull();
    expect(validOutcomeNumber(4, 3)).toBeNull();
    expect(validOutcomeNumber(-1, 3)).toBeNull();
    expect(validOutcomeNumber(1.5, 3)).toBeNull();
    expect(validOutcomeNumber(1, 0)).toBeNull();
  });
});

describe("noteFromExcerptPrompt", () => {
  const base = {
    nodeTitle: "Subnetting",
    outcomes: [{ number: 1, statement: "Menghitung jumlah host", bloom: "menerapkan" as const }],
    excerpt: "Rumus host = 2^n - 2",
    message: "Penjelasan lengkap tutor. Rumus host = 2^n - 2. Contoh lain.",
  };

  it("memuat node, capaian, pesan tutor, dan potongan", () => {
    const p = noteFromExcerptPrompt(base);
    expect(p).toContain("Node: Subnetting");
    expect(p).toContain("1. Menghitung jumlah host (Bloom: Menerapkan)");
    expect(p).toContain("<pesan_tutor>\nPenjelasan lengkap tutor.");
    expect(p).toContain("<potongan>\nRumus host = 2^n - 2\n</potongan>");
  });

  it("memotong pesan tutor yang sangat panjang", () => {
    const p = noteFromExcerptPrompt({ ...base, message: "x".repeat(20_000) });
    expect(p).toContain("x".repeat(12_000) + "\n[…]");
    expect(p).not.toContain("x".repeat(12_001));
  });
});
