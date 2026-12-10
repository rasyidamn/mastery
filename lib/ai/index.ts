import "server-only";

import { readAIConfig, type AIConfig, type ProviderName } from "./config";
import { AIError } from "./errors";
import { AISDKProvider } from "./providers/ai-sdk";
import { AnthropicProvider } from "./providers/anthropic";
import { ClaudeCliProvider } from "./providers/claude-cli";
import type { AIProvider } from "./types";

export type { AIProvider, AIUsage, ChatMessage } from "./types";
export { AIError, logAIError, toAIError } from "./errors";

let cached: { key: string; provider: AIProvider } | null = null;

function createProvider(config: AIConfig): AIProvider {
  switch (config.provider) {
    case "claude-cli":
      return new ClaudeCliProvider(config);
    case "anthropic":
      return new AnthropicProvider(config);
    default:
      return new AISDKProvider(config);
  }
}

/**
 * Pilih provider AI berdasarkan AI_PROVIDER. Kode fitur hanya memakai interface AIProvider.
 * Melempar AIError("config") dengan daftar variabel yang kurang bila konfigurasi tidak valid.
 */
export function getAI(): AIProvider {
  const result = readAIConfig();
  if (!result.ok) {
    throw new AIError(
      "config",
      `AI belum dikonfigurasi dengan benar: ${result.errors.join("; ")}. Periksa file .env.`,
      result.errors.join("; "),
    );
  }
  // Konfigurasi bisa berubah saat development (.env diedit); buat ulang bila berbeda.
  const key = JSON.stringify(result.config);
  if (cached?.key !== key) cached = { key, provider: createProvider(result.config) };
  return cached.provider;
}

export type AIStatus =
  | { ok: true; provider: ProviderName; model: string; timeoutMs: number }
  | { ok: false; provider: string | null; errors: string[] };

/** Info provider aktif untuk ditampilkan di UI (tanpa rahasia). */
export function getAIStatus(): AIStatus {
  const result = readAIConfig();
  if (!result.ok) return result;
  const provider = getAI();
  return { ok: true, provider: provider.name, model: provider.model, timeoutMs: result.config.timeoutMs };
}
