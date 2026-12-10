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
    const r = readAIConfig({ AI_PROVIDER: "mistral", AI_EFFORT: "turbo" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join(" ")).toMatch(/AI_PROVIDER tidak dikenal/);
      expect(r.errors.join(" ")).toMatch(/AI_EFFORT harus/);
    }
  });

  it("provider AI SDK mewajibkan variabelnya, dengan pesan yang menyebut namanya", () => {
    const r = readAIConfig({ AI_PROVIDER: "openai" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/OPENAI_API_KEY, AI_MODEL/);
  });

  it("openai-compatible: API key boleh kosong, URL harus http(s), effort hanya bila diisi", () => {
    const r = readAIConfig({ AI_PROVIDER: "openai-compatible", AI_MODEL: "qwen3", OPENAI_COMPATIBLE_BASE_URL: "http://localhost:11434/v1" });
    expect(r).toMatchObject({ ok: true, config: { provider: "openai-compatible", apiKey: null, effort: null, maxTokens: 32_000 } });
    const bad = readAIConfig({ AI_PROVIDER: "openai-compatible", AI_MODEL: "x", OPENAI_COMPATIBLE_BASE_URL: "ftp://x" });
    expect(bad.ok).toBe(false);
  });

  it("azure memakai nama deployment sebagai model", () => {
    const r = readAIConfig({
      AI_PROVIDER: "azure-openai",
      AZURE_OPENAI_API_KEY: "k",
      AZURE_OPENAI_RESOURCE_NAME: "res",
      AZURE_OPENAI_DEPLOYMENT: "gpt-tutor",
      AI_EFFORT: "high",
    });
    expect(r).toMatchObject({ ok: true, config: { provider: "azure-openai", model: "gpt-tutor", effort: "high" } });
  });

  it("menolak AI_PROVIDER kosong", () => {
    const r = readAIConfig({});
    expect(r).toMatchObject({ ok: false, errors: ["AI_PROVIDER belum diisi"] });
  });
});
