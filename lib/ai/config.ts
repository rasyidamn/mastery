import { z } from "zod";

/**
 * Konfigurasi provider AI dari environment variable (pola FixLog: satu AI_PROVIDER untuk seluruh aplikasi).
 * Sengaja tanpa "server-only" agar bisa dipakai instrumentation saat startup.
 * Jangan pernah mengimpornya dari Client Component.
 */

export const AI_PROVIDERS = ["anthropic", "openai", "gemini", "azure-openai", "openai-compatible", "claude-cli"] as const;
export type ProviderName = (typeof AI_PROVIDERS)[number];

export const PROVIDER_LABELS: Record<ProviderName, string> = {
  anthropic: "Claude API",
  openai: "OpenAI",
  gemini: "Google Gemini",
  "azure-openai": "Azure OpenAI",
  "openai-compatible": "Endpoint OpenAI-compatible",
  "claude-cli": "Claude Code CLI",
};

export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

/** Model bawaan untuk provider anthropic bila AI_MODEL kosong. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

/** Variabel env yang wajib diisi per provider (selain AI_PROVIDER). */
export const REQUIRED_ENV: Record<ProviderName, readonly string[]> = {
  // Kredensial Claude API boleh kosong: SDK mencari sendiri (ANTHROPIC_AUTH_TOKEN / `ant auth login`).
  anthropic: [],
  openai: ["OPENAI_API_KEY", "AI_MODEL"],
  gemini: ["GOOGLE_GENERATIVE_AI_API_KEY", "AI_MODEL"],
  "azure-openai": ["AZURE_OPENAI_API_KEY", "AZURE_OPENAI_RESOURCE_NAME", "AZURE_OPENAI_DEPLOYMENT"],
  "openai-compatible": ["OPENAI_COMPATIBLE_BASE_URL", "AI_MODEL"],
  "claude-cli": [],
};

/** Nama env API key per provider (untuk pesan error). */
export const API_KEY_ENV: Partial<Record<ProviderName, string>> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GOOGLE_GENERATIVE_AI_API_KEY",
  "azure-openai": "AZURE_OPENAI_API_KEY",
  "openai-compatible": "OPENAI_COMPATIBLE_API_KEY",
};

/** Env berisi rahasia: tidak diteruskan ke proses claude-cli dan disamarkan di log. */
export const SECRET_ENV = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "OPENAI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "AZURE_OPENAI_API_KEY",
  "OPENAI_COMPATIBLE_API_KEY",
  "DATABASE_URL",
] as const;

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

const envSchema = z
  .object({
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
    OPENAI_API_KEY: optional,
    GOOGLE_GENERATIVE_AI_API_KEY: optional,
    AZURE_OPENAI_API_KEY: optional,
    AZURE_OPENAI_RESOURCE_NAME: optional,
    AZURE_OPENAI_DEPLOYMENT: optional,
    OPENAI_COMPATIBLE_BASE_URL: optional.pipe(
      z
        .url({
          protocol: /^https?$/,
          error: "OPENAI_COMPATIBLE_BASE_URL harus berupa URL http(s), contoh: http://localhost:11434/v1",
        })
        .optional(),
    ),
    OPENAI_COMPATIBLE_API_KEY: optional,
    OPENAI_COMPATIBLE_SESSION_HEADER: optional.pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9-]+$/, "OPENAI_COMPATIBLE_SESSION_HEADER harus berupa nama header, contoh: x-opencode-session")
        .optional(),
    ),
  })
  .superRefine((env, ctx) => {
    const missing = REQUIRED_ENV[env.AI_PROVIDER].filter((key) => !env[key as keyof typeof env]);
    if (missing.length) {
      ctx.addIssue({
        code: "custom",
        path: missing,
        message: `AI_PROVIDER=${env.AI_PROVIDER} membutuhkan variabel berikut, tetapi belum diisi: ${missing.join(", ")}`,
      });
    }
  });

type Base = { timeoutMs: number; maxTokens: number };

/** Provider lewat Vercel AI SDK (OpenAI, Gemini, Azure, OpenAI-compatible). */
export type AISDKConfig = Base & {
  model: string;
  /** null = jangan kirim pengaturan reasoning (AI_EFFORT kosong); sebagian model/endpoint menolaknya. */
  effort: EffortLevel | null;
} & (
    | { provider: "openai" | "gemini"; apiKey: string }
    | { provider: "azure-openai"; apiKey: string; resourceName: string }
    | {
        provider: "openai-compatible";
        baseURL: string;
        apiKey: string | null;
        /** Header berisi ID percakapan (mis. OpenCode Go mewajibkan x-opencode-session). null = tidak dikirim. */
        sessionHeader: string | null;
      }
  );

export type AIConfig =
  | { provider: "claude-cli"; model: string | null; timeoutMs: number }
  | (Base & {
      provider: "anthropic";
      model: string;
      /** Kosong: SDK mencari kredensial sendiri (ANTHROPIC_AUTH_TOKEN atau profil `ant auth login`). */
      apiKey: string | null;
      effort: EffortLevel;
    })
  | AISDKConfig;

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
  const base = { timeoutMs: env.AI_TIMEOUT_MS, maxTokens: env.AI_MAX_TOKENS };
  const effort = env.AI_EFFORT ?? null;
  // Semua field wajib sudah dicek di superRefine, jadi "!" aman di bawah.
  switch (env.AI_PROVIDER) {
    case "claude-cli":
      return { ok: true, config: { provider: "claude-cli", model: env.AI_MODEL ?? null, timeoutMs: env.AI_TIMEOUT_MS } };
    case "anthropic":
      return {
        ok: true,
        config: {
          provider: "anthropic",
          model: env.AI_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
          apiKey: env.ANTHROPIC_API_KEY ?? null,
          // Tutor adalah percakapan: "medium" cukup dan menghemat biaya. Naikkan bila penjelasan terasa dangkal.
          effort: effort ?? "medium",
          ...base,
        },
      };
    case "openai":
      return { ok: true, config: { provider: "openai", model: env.AI_MODEL!, apiKey: env.OPENAI_API_KEY!, effort, ...base } };
    case "gemini":
      return {
        ok: true,
        config: { provider: "gemini", model: env.AI_MODEL!, apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY!, effort, ...base },
      };
    case "azure-openai":
      return {
        ok: true,
        config: {
          provider: "azure-openai",
          // Untuk Azure, nama deployment dipakai sebagai nama model.
          model: env.AZURE_OPENAI_DEPLOYMENT!,
          apiKey: env.AZURE_OPENAI_API_KEY!,
          resourceName: env.AZURE_OPENAI_RESOURCE_NAME!,
          effort,
          ...base,
        },
      };
    case "openai-compatible":
      return {
        ok: true,
        config: {
          provider: "openai-compatible",
          model: env.AI_MODEL!,
          baseURL: env.OPENAI_COMPATIBLE_BASE_URL!,
          apiKey: env.OPENAI_COMPATIBLE_API_KEY ?? null,
          sessionHeader: env.OPENAI_COMPATIBLE_SESSION_HEADER ?? null,
          effort,
          ...base,
        },
      };
  }
}
