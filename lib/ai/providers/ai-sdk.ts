import "server-only";

import { randomUUID } from "node:crypto";

import { createAzure } from "@ai-sdk/azure";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, Output, streamText, type LanguageModel, type LanguageModelUsage, type ModelMessage } from "ai";
import type { z } from "zod";

import { imagePlaceholder } from "../../attachments";
import type { AISDKConfig, EffortLevel } from "../config";
import { AIError, toAIError, userMessage, type AIErrorContext } from "../errors";
import { parseJsonFromText } from "../json";
import type { AIProvider, AIUsage, ChatMessage, JSONOptions, StreamOptions } from "../types";

function createModel(config: AISDKConfig): LanguageModel {
  switch (config.provider) {
    case "openai":
      return createOpenAI({ apiKey: config.apiKey })(config.model);
    case "gemini":
      return createGoogleGenerativeAI({ apiKey: config.apiKey })(config.model);
    case "azure-openai":
      // Chat Completions: didukung oleh semua deployment Azure OpenAI.
      return createAzure({ apiKey: config.apiKey, resourceName: config.resourceName }).chat(config.model);
    case "openai-compatible":
      return createOpenAICompatible({
        name: "openai-compatible",
        baseURL: config.baseURL,
        // Kirim JSON schema (Ollama ≥0.5, LM Studio, vLLM, OpenRouter mendukung). Bila ditolak, chatJSON jatuh ke parse teks.
        supportsStructuredOutputs: true,
        // Catat token juga saat streaming (endpoint yang tidak mendukung akan mengabaikannya).
        includeUsage: true,
        ...(config.apiKey ? { apiKey: config.apiKey } : {}),
      })(config.model);
  }
}

/** ChatMessage → pesan AI SDK. Tanpa `withImages`, gambar diganti teks penanda. */
function toModelMessages(messages: ChatMessage[], withImages: boolean): ModelMessage[] {
  return messages.map((m): ModelMessage => {
    const images = m.images ?? [];
    if (m.role === "assistant") return { role: "assistant", content: m.content };
    if (!images.length) return { role: "user", content: m.content };
    if (!withImages) {
      return { role: "user", content: [m.content, imagePlaceholder(images.length)].filter(Boolean).join("\n\n") };
    }
    return {
      role: "user",
      content: [
        ...images.map((img) => ({ type: "image" as const, image: img.data, mediaType: img.mediaType })),
        ...(m.content ? [{ type: "text" as const, text: m.content }] : []),
      ],
    };
  });
}

/** Identitas aplikasi di header User-Agent (sebagian gateway meminta klien menyebut namanya sendiri). */
const USER_AGENT = "mastery/1.0 (aplikasi belajar pribadi)";

/**
 * Pemakaian token AI SDK → AIUsage. inputTokens AI SDK sudah termasuk token cache, sedangkan
 * AIUsage (seperti Claude API) memisahkannya, supaya perkiraan biaya tidak menghitung cache dua kali.
 */
function toUsage(model: string, u: LanguageModelUsage | undefined): AIUsage | null {
  if (!u || (u.inputTokens === undefined && u.outputTokens === undefined)) return null;
  const cacheRead = u.inputTokenDetails?.cacheReadTokens ?? 0;
  const cacheWrite = u.inputTokenDetails?.cacheWriteTokens ?? 0;
  const input = u.inputTokenDetails?.noCacheTokens ?? Math.max(0, (u.inputTokens ?? 0) - cacheRead - cacheWrite);
  return { model, inputTokens: input, outputTokens: u.outputTokens ?? 0, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, costUsd: null };
}

/**
 * Provider berbasis Vercel AI SDK: OpenAI, Google Gemini, Azure OpenAI, dan endpoint OpenAI-compatible
 * (Ollama, LM Studio, vLLM, OpenRouter, OpenCode Go, dan lain-lain). Porting dari FixLog, ditambah
 * pencatatan token, batas token keluaran, dan effort (reasoning).
 */
export class AISDKProvider implements AIProvider {
  readonly name: AISDKConfig["provider"];
  readonly model: string;
  private readonly languageModel: LanguageModel;

  constructor(private readonly config: AISDKConfig) {
    this.name = config.provider;
    this.model = config.model;
    this.languageModel = createModel(config);
  }

  private ctx(): AIErrorContext {
    return { provider: this.name, model: this.model, timeoutMs: this.config.timeoutMs };
  }

  /** Effort hanya dikirim bila AI_EFFORT diisi: model non-reasoning / sebagian endpoint menolaknya. */
  private reasoning(override?: EffortLevel): { reasoning?: EffortLevel } {
    if (!this.config.effort) return {};
    return { reasoning: override ?? this.config.effort };
  }

  /** Header tambahan untuk endpoint OpenAI-compatible: User-Agent aplikasi dan ID percakapan bila diminta. */
  private headers(conversationId?: string): Record<string, string> | undefined {
    if (this.config.provider !== "openai-compatible") return undefined;
    const h: Record<string, string> = { "User-Agent": USER_AGENT };
    if (this.config.sessionHeader) h[this.config.sessionHeader] = conversationId ?? randomUUID();
    return h;
  }

  private common(conversationId?: string) {
    return {
      model: this.languageModel,
      headers: this.headers(conversationId),
      maxOutputTokens: this.config.maxTokens,
      timeout: this.config.timeoutMs,
      maxRetries: 1,
    };
  }

  async *chatStream(messages: ChatMessage[], system: string, opts: StreamOptions = {}): AsyncIterable<string> {
    let produced = false;
    let usage: AIUsage | null = null;
    try {
      const result = streamText({
        ...this.common(opts.conversationId),
        ...this.reasoning(),
        instructions: system,
        messages: toModelMessages(messages, true),
        abortSignal: opts.signal,
        // Default AI SDK mencetak objek error lengkap (termasuk isi percakapan) ke console.
        // Error sudah ditangani & dicatat (tersamarkan) lewat logAIError.
        onError: () => {},
      });
      for await (const part of result.stream) {
        if (part.type === "text-delta") {
          if (part.text) {
            produced = true;
            yield part.text;
          }
        } else if (part.type === "finish") {
          usage = toUsage(this.model, part.totalUsage);
          if (part.finishReason === "content-filter" && !produced) {
            throw new AIError("refusal", userMessage("refusal", this.ctx()), "finishReason=content-filter");
          }
        } else if (part.type === "error") {
          throw part.error;
        } else if (part.type === "abort") {
          if (opts.signal?.aborted) return;
          // Dibatalkan bukan oleh user → batas waktu (AI_TIMEOUT_MS) habis.
          throw new AIError("timeout", userMessage("timeout", this.ctx()), `Stream dihentikan setelah ${this.config.timeoutMs} ms`);
        }
      }
    } catch (err) {
      if (opts.signal?.aborted) return;
      throw toAIError(err, this.ctx());
    } finally {
      if (usage) opts.onUsage?.(usage);
    }
    if (!produced && !opts.signal?.aborted) {
      throw new AIError("invalid_output", userMessage("invalid_output", this.ctx()), "Jawaban kosong");
    }
  }

  /**
   * Structured output: generateText + Output.object. Untuk endpoint OpenAI-compatible yang tidak
   * mendukung structured output (sebagian model Ollama), jatuh ke parse JSON dari teks biasa.
   */
  async chatJSON<T>(messages: ChatMessage[], system: string, schema: z.ZodType<T>, opts: JSONOptions = {}): Promise<T> {
    try {
      const result = await generateText({
        ...this.common(opts.conversationId),
        ...this.reasoning(opts.effort),
        instructions: system,
        messages: toModelMessages(messages, false),
        output: Output.object({ schema }),
        abortSignal: opts.signal,
      });
      const usage = toUsage(this.model, result.totalUsage);
      if (usage) opts.onUsage?.(usage);
      return result.output as T;
    } catch (err) {
      const aiErr = toAIError(err, this.ctx());
      const canFallback = this.name === "openai-compatible" && (aiErr.code === "invalid_output" || aiErr.code === "unknown");
      if (!canFallback || opts.signal?.aborted) throw aiErr;
      return this.jsonFromText(messages, system, schema, opts);
    }
  }

  private async jsonFromText<T>(messages: ChatMessage[], system: string, schema: z.ZodType<T>, opts: JSONOptions): Promise<T> {
    const { toJSONSchema } = await import("zod");
    const instructions = `${system}\n\nBalas HANYA dengan satu objek JSON (tanpa teks lain, tanpa blok kode) yang sesuai JSON Schema berikut:\n${JSON.stringify(toJSONSchema(schema))}`;
    try {
      const result = await generateText({
        ...this.common(opts.conversationId),
        instructions,
        messages: toModelMessages(messages, false),
        abortSignal: opts.signal,
      });
      const usage = toUsage(this.model, result.totalUsage);
      if (usage) opts.onUsage?.(usage);
      return parseJsonFromText(result.text, schema, this.ctx());
    } catch (err) {
      throw toAIError(err, this.ctx());
    }
  }
}
