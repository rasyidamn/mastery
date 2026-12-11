import "server-only";

import { AI_TASKS, readAIConfig, type AIConfig, type AITask, type ProviderName } from "./config";
import { AIError } from "./errors";
import { AISDKProvider } from "./providers/ai-sdk";
import { AnthropicProvider } from "./providers/anthropic";
import { ClaudeCliProvider } from "./providers/claude-cli";
import type { AIProvider } from "./types";

export type { AIProvider, AIUsage, ChatMessage } from "./types";
export { AIError, logAIError, toAIError } from "./errors";

// Satu instance per konfigurasi (model per pekerjaan bisa berbeda). Konfigurasi bisa berubah saat
// development (.env diedit); instance lama dibuang bila cache membesar.
const cache = new Map<string, AIProvider>();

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
 * Provider AI untuk satu pekerjaan, berdasarkan AI_PROVIDER dan AI_MODEL / AI_MODEL_<PEKERJAAN>.
 * Kode fitur hanya memakai interface AIProvider.
 * Melempar AIError("config") dengan daftar variabel yang kurang bila konfigurasi tidak valid.
 */
export function getAI(task?: AITask): AIProvider {
  const result = readAIConfig(process.env, task);
  if (!result.ok) {
    throw new AIError(
      "config",
      `AI belum dikonfigurasi dengan benar: ${result.errors.join("; ")}. Periksa file .env.`,
      result.errors.join("; "),
    );
  }
  const key = JSON.stringify(result.config);
  let provider = cache.get(key);
  if (!provider) {
    if (cache.size >= 20) cache.clear();
    provider = createProvider(result.config);
    cache.set(key, provider);
  }
  return provider;
}

export type AIStatus =
  | { ok: true; provider: ProviderName; model: string; timeoutMs: number }
  | { ok: false; provider: string | null; errors: string[] };

/** Info provider aktif (tanpa rahasia) untuk ditampilkan di UI; dengan `task`, model untuk pekerjaan itu. */
export function getAIStatus(task?: AITask): AIStatus {
  const result = readAIConfig(process.env, task);
  if (!result.ok) return result;
  const provider = getAI(task);
  return { ok: true, provider: provider.name, model: provider.model, timeoutMs: result.config.timeoutMs };
}

/** Model yang dipakai tiap pekerjaan (null bila konfigurasi AI tidak valid). */
export function getAITaskModels(): { task: AITask; model: string; effort: string | null }[] | null {
  const models = [];
  for (const task of AI_TASKS) {
    const r = readAIConfig(process.env, task);
    if (!r.ok) return null;
    models.push({ task, model: getAI(task).model, effort: "effort" in r.config ? (r.config.effort ?? null) : null });
  }
  return models;
}
