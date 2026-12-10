import { describe, expect, it } from "vitest";

import { toAIError } from "./errors";

const ctx = { provider: "openai-compatible" as const, model: "qwen3", timeoutMs: 1000 };

describe("toAIError (error AI SDK & jaringan)", () => {
  it("memetakan status HTTP", () => {
    expect(toAIError({ name: "AI_APICallError", statusCode: 401, message: "Unauthorized" }, ctx).code).toBe("auth");
    expect(toAIError({ name: "AI_APICallError", statusCode: 429, message: "Too many" }, ctx).code).toBe("rate_limit");
    expect(toAIError({ name: "AI_APICallError", statusCode: 404, message: "no model" }, ctx).code).toBe("model_not_found");
    expect(toAIError({ name: "AI_APICallError", statusCode: 503, message: "busy" }, ctx).code).toBe("unavailable");
  });

  it("membuka AI_RetryError dan mengenali error jaringan", () => {
    const err = { name: "AI_RetryError", lastError: { name: "TypeError", message: "fetch failed", cause: { code: "ECONNREFUSED" } } };
    const e = toAIError(err, ctx);
    expect(e.code).toBe("network");
    expect(e.message).toMatch(/OPENAI_COMPATIBLE_BASE_URL/);
  });

  it("menyamarkan API key di detail log", () => {
    const e = toAIError(new Error("bad key sk-abcdefghijklmnop"), ctx);
    expect(e.detail).not.toMatch(/sk-abcdef/);
  });
});
