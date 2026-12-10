import Anthropic from "@anthropic-ai/sdk";

import { API_KEY_ENV, PROVIDER_LABELS, SECRET_ENV, type ProviderName } from "./config";

export const AI_ERROR_CODES = [
  "config",
  "cli_not_found",
  "auth",
  "rate_limit",
  "timeout",
  "model_not_found",
  "refusal",
  "invalid_output",
  "network",
  "unavailable",
  "unknown",
] as const;

export type AIErrorCode = (typeof AI_ERROR_CODES)[number];

/** Error AI dengan pesan Bahasa Indonesia yang aman ditampilkan ke user. */
export class AIError extends Error {
  constructor(
    readonly code: AIErrorCode,
    /** Pesan untuk user (Bahasa Indonesia). */
    message: string,
    /** Detail teknis untuk log server. Sudah disamarkan dari rahasia. */
    readonly detail?: string,
  ) {
    super(message);
    this.name = "AIError";
  }
}

export type AIErrorContext = { provider: ProviderName; model?: string; timeoutMs?: number };

export function userMessage(code: AIErrorCode, ctx: AIErrorContext): string {
  const label = PROVIDER_LABELS[ctx.provider];
  const keyVar = API_KEY_ENV[ctx.provider];
  switch (code) {
    case "config":
      return "AI belum dikonfigurasi dengan benar. Periksa file .env.";
    case "cli_not_found":
      return "Perintah `claude` tidak ditemukan di server. Pasang Claude Code CLI lalu login, atau ganti AI_PROVIDER.";
    case "auth":
      if (ctx.provider === "claude-cli") {
        return "Claude Code CLI belum login atau sesinya kedaluwarsa. Jalankan `claude` di terminal server lalu login ulang.";
      }
      if (ctx.provider === "anthropic") {
        return "Kredensial Claude API ditolak atau tidak ditemukan. Isi ANTHROPIC_API_KEY di .env (atau jalankan `ant auth login` di server).";
      }
      return `API key ${label} ditolak (salah, kedaluwarsa, atau tidak punya akses).${keyVar ? ` Periksa ${keyVar} di .env.` : ""}`;
    case "rate_limit":
      return `Batas pemakaian ${label} tercapai (rate limit atau kuota habis). Tunggu sebentar lalu coba lagi.`;
    case "timeout":
      return `AI tidak selesai menjawab dalam ${Math.round((ctx.timeoutMs ?? 0) / 1000)} detik. Coba lagi, atau naikkan AI_TIMEOUT_MS.`;
    case "model_not_found":
      return `Model "${ctx.model ?? "?"}" tidak ditemukan atau tidak tersedia di ${label}. Periksa ${ctx.provider === "azure-openai" ? "AZURE_OPENAI_DEPLOYMENT" : "AI_MODEL"} di .env.`;
    case "refusal":
      return "AI menolak melanjutkan jawaban ini. Coba ubah atau perjelas pertanyaannya.";
    case "invalid_output":
      return "Jawaban AI kosong atau tidak sesuai format yang diharapkan.";
    case "network":
      return `Tidak bisa terhubung ke ${label}. Periksa koneksi jaringan server${ctx.provider === "openai-compatible" ? " dan OPENAI_COMPATIBLE_BASE_URL (apakah server model sudah berjalan?)" : ""}.`;
    case "unavailable":
      return `${label} sedang sibuk atau bermasalah. Coba lagi beberapa saat lagi.`;
    case "unknown":
      return `Terjadi kesalahan saat menghubungi ${label}.`;
  }
}

/** Samarkan nilai rahasia dari teks sebelum ditulis ke log. */
export function redact(text: string): string {
  let out = text;
  for (const key of SECRET_ENV) {
    const value = process.env[key]?.trim();
    if (value && value.length >= 6) out = out.split(value).join("***");
  }
  // Pola umum API key, berjaga-jaga bila muncul di pesan error.
  return out.replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,})\b/g, "***");
}

/** Error dari SDK resmi Anthropic (provider anthropic). null bila bukan error Anthropic. */
function classifyAnthropic(err: unknown): AIErrorCode | null {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (err instanceof Anthropic.APIConnectionError) return "network";
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return "auth";
  if (err instanceof Anthropic.NotFoundError) return "model_not_found";
  if (err instanceof Anthropic.RateLimitError) return "rate_limit";
  if (err instanceof Anthropic.InternalServerError) return "unavailable";
  if (err instanceof Anthropic.APIError) {
    if (err.status === 529 || err.status === 503) return "unavailable";
    if (err.status === 408 || err.status === 504) return "timeout";
    if (err.status === 400 && /model/i.test(err.message) && /not.?found|invalid|unknown|unsupported/i.test(err.message)) {
      return "model_not_found";
    }
    return "unknown";
  }
  // Mis. kredensial sama sekali tidak ditemukan saat membuat client.
  if (err instanceof Anthropic.AnthropicError && /api.?key|auth|credential/i.test(err.message)) return "auth";
  return null;
}

type ErrorLike = { name?: string; message?: string; statusCode?: number; cause?: unknown; lastError?: unknown; code?: string };

function asErrorLike(err: unknown): ErrorLike {
  return typeof err === "object" && err !== null ? (err as ErrorLike) : { message: String(err) };
}

function classifyStatus(status: number, message: string): AIErrorCode {
  if (status === 401 || status === 403) return "auth";
  // Gemini mengembalikan 400 untuk API key tidak valid.
  if (status === 400 && /api.?key/i.test(message) && /(invalid|not valid|expired|missing)/i.test(message)) return "auth";
  if (status === 404) return "model_not_found";
  if (status === 429) return "rate_limit";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 500) return "unavailable";
  if (status === 400 && /model/i.test(message) && /(not.?found|does not exist|invalid|unknown|unsupported)/i.test(message)) {
    return "model_not_found";
  }
  return "unknown";
}

/** Error dari Vercel AI SDK (OpenAI, Gemini, Azure, OpenAI-compatible) dan error jaringan umum (dari FixLog). */
function classify(err: unknown, depth = 0): AIErrorCode {
  const anthropic = classifyAnthropic(err);
  if (anthropic) return anthropic;

  const e = asErrorLike(err);
  const name = e.name ?? "";
  const msg = e.message ?? "";
  if (name === "AI_RetryError" && e.lastError && depth < 3) return classify(e.lastError, depth + 1);
  if (name === "TimeoutError" || name === "AbortError") return "timeout";
  if (name === "AI_LoadAPIKeyError" || name === "AI_LoadSettingError") return "config";
  if (name === "AI_NoSuchModelError") return "model_not_found";
  if (
    name === "AI_NoObjectGeneratedError" ||
    name === "AI_NoOutputGeneratedError" ||
    name === "AI_TypeValidationError" ||
    name === "AI_JSONParseError" ||
    name === "AI_NoContentGeneratedError"
  ) {
    return "invalid_output";
  }
  if (typeof e.statusCode === "number") {
    const byStatus = classifyStatus(e.statusCode, msg);
    if (byStatus !== "unknown") return byStatus;
  }
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|UND_ERR_SOCKET|fetch failed|getaddrinfo|terminated|other side closed|socket hang up/i.test(`${e.code ?? ""} ${msg}`)) {
    return "network";
  }
  if (/timed? ?out|aborted due to timeout/i.test(msg)) return "timeout";
  if (e.cause && depth < 3) {
    const inner = classify(e.cause, depth + 1);
    if (inner !== "unknown") return inner;
  }
  return "unknown";
}

/** Ubah error apa pun dari provider menjadi AIError dengan pesan Bahasa Indonesia. */
export function toAIError(err: unknown, ctx: AIErrorContext): AIError {
  if (err instanceof AIError) return err;
  const code = classify(err);
  const e = asErrorLike(err);
  const detail = redact(`${e?.name ?? "Error"}: ${e?.message ?? String(err)}`).slice(0, 2000);
  return new AIError(code, userMessage(code, ctx), detail);
}

export function logAIError(err: AIError, ctx: { provider: string; model?: string }, action: string) {
  console.error(
    `[ai] ${action} gagal · provider=${ctx.provider} model=${ctx.model ?? "-"} code=${err.code}` +
      (err.detail ? ` · ${err.detail}` : ""),
  );
}
