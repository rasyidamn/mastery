import { describe, expect, it } from "vitest";

import { readAIConfig } from "./config";

describe("readAIConfig", () => {
  it("anthropic memakai model & effort bawaan", () => {
    const r = readAIConfig({ AI_PROVIDER: "anthropic" });
    expect(r).toMatchObject({ ok: true, config: { provider: "anthropic", model: "claude-opus-5-5", effort: "medium", apiKey: null } });
  });

  it("nilai kosong dianggap tidak diisi", () => {
    const r = readAIConfig({ AI_PROVIDER: "claude-cli", AI_MODEL: "  ", AI_TIMEOUT_MS: "" });
    expect(r).toMatchObject({ ok: true, config: { provider: "claude-cli", model: null, timeoutMs: 300_000 } });
  });

  it("menolak provider & effort tak dikenal dengan pesan Indonesia", () => {
    const r = readAIConfig({ AI_PROVIDER: "openai", AI_EFFORT: "turbo" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join(" ")).toMatch(/AI_PROVIDER tidak dikenal/);
      expect(r.errors.join(" ")).toMatch(/AI_EFFORT harus/);
    }
  });

  it("menolak AI_PROVIDER kosong", () => {
    const r = readAIConfig({});
    expect(r).toMatchObject({ ok: false, errors: ["AI_PROVIDER belum diisi"] });
  });
});
