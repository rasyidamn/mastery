import { describe, expect, it } from "vitest";

import { estimateCost, priceFor } from "./pricing";

describe("pricing", () => {
  it("nama persis atau berakhiran tanggal, bukan prefix bebas", () => {
    expect(priceFor("kimi-k3.1-pro")?.input).toBe(2);
    expect(priceFor("kimi-k3")?.input).toBe(3);
    expect(priceFor("hy4-flash")).toBeNull();
    expect(priceFor("glm-5.3-flash")?.input).toBe(0.15);
  });

  it("memilih model Claude yang tepat", () => {
    expect(priceFor("claude-opus-5-5")?.input).toBe(4);
    expect(priceFor("claude-opus-5")?.input).toBe(5);
    expect(priceFor("claude-opus-5-20261001")?.input).toBe(5);
    expect(priceFor("gpt-x")).toBeNull();
  });

  it("menghitung biaya per juta token termasuk cache", () => {
    const cost = estimateCost("claude-opus-5-5", {
      inputTokens: 1_000_000,
      outputTokens: 100_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 0,
    });
    expect(cost).toBeCloseTo(4 + 2 + 0.2);
    expect(estimateCost("model-lain", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull();
  });
});
