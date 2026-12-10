import { z } from "zod";

/**
 * Konfigurasi provider AI dari environment variable.
 * Sengaja tanpa "server-only" agar bisa dipakai instrumentation.ts saat startup.
 * Jangan pernah mengimpornya dari Client Component.
 */

export const AI_PROVIDERS = ["anthropic", "claude-cli"] as const;
export type ProviderName = (typeof AI_PROVIDERS)[number];

export const PROVIDER_LABELS: Record<ProviderName, string> = {
  anthropic: "Claude API",
  "claude-cli": "Claude Code CLI",
};

export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

/** Model bawaan untuk provider anthropic bila AI_MODEL kosong. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

/** Env berisi rahasia: tidak diteruskan ke proses claude-cli dan disamarkan di log. */
export const SECRET_ENV = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "DATABASE_URL"] as const;

// String kosong / spasi dianggap tidak diisi.
const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const intWithDefault = (name: string, fallback: number, min: number, max: number) =>
  optional
    .transform((v) => v ?? String(fallback))
    .pipe(
      z.coerce
        .number<string>({ error: `${name} harus berupa angka` })
        .int(`${name} harus bilangan bulat`)
        .min(min, `${name} minimal ${min}`)
        .max(max, `${name} maksimal ${max}`),
    );

const envSchema = z.object({
  AI_PROVIDER: z
    .string({ error: "AI_PROVIDER belum diisi" })
    .trim()
    .min(1, "AI_PROVIDER belum diisi")
    .pipe(z.enum(AI_PROVIDERS, { error: `AI_PROVIDER tidak dikenal. Pilihan: ${AI_PROVIDERS.join(", ")}` })),
  AI_MODEL: optional,
  AI_EFFORT: optional.pipe(
    z.enum(EFFORT_LEVELS, { error: `AI_EFFORT harus salah satu dari: ${EFFORT_LEVELS.join(", ")}` }).optional(),
  ),
  AI_TIMEOUT_MS: intWithDefault("AI_TIMEOUT_MS", 300_000, 1000, 900_000),
  AI_MAX_TOKENS: intWithDefault("AI_MAX_TOKENS", 32_000, 1024, 128_000),
  ANTHROPIC_API_KEY: optional,
});

type Base = { timeoutMs: number };
export type AIConfig =
  | (Base & { provider: "claude-cli"; model: string | null })
  | (Base & {
      provider: "anthropic";
      model: string;
      /** Kosong: SDK mencari kredensial sendiri (ANTHROPIC_AUTH_TOKEN atau profil `ant auth login`). */
      apiKey: string | null;
      effort: EffortLevel;
      maxTokens: number;
    });

export type AIConfigResult = { ok: true; config: AIConfig } | { ok: false; provider: string | null; errors: string[] };

export function readAIConfig(source: Record<string, string | undefined> = process.env): AIConfigResult {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    return {
      ok: false,
      provider: source.AI_PROVIDER?.trim() || null,
      errors: [...new Set(parsed.error.issues.map((i) => i.message))],
    };
  }
  const env = parsed.data;
  const timeoutMs = env.AI_TIMEOUT_MS;
  if (env.AI_PROVIDER === "claude-cli") {
    return { ok: true, config: { provider: "claude-cli", model: env.AI_MODEL ?? null, timeoutMs } };
  }
  return {
    ok: true,
    config: {
      provider: "anthropic",
      model: env.AI_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
      apiKey: env.ANTHROPIC_API_KEY ?? null,
      // Tutor adalah percakapan: "medium" cukup dan menghemat biaya. Naikkan bila penjelasan terasa dangkal.
      effort: env.AI_EFFORT ?? "medium",
      maxTokens: env.AI_MAX_TOKENS,
      timeoutMs,
    },
  };
}
