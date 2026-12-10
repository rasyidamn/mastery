import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

import type { AIConfig } from "../config";
import { AIError, toAIError, userMessage, type AIErrorContext } from "../errors";
import type { AIProvider, AIUsage, ChatMessage, JSONOptions, StreamOptions } from "../types";

type ApiConfig = Extract<AIConfig, { provider: "anthropic" }>;

/** Model yang mendukung fallback server-side saat permintaan ditolak (refusal). */
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

function toParams(messages: ChatMessage[]): Anthropic.Beta.BetaMessageParam[] {
  return messages.map((m): Anthropic.Beta.BetaMessageParam => {
    const images = m.images ?? [];
    if (m.role === "assistant" || !images.length) return { role: m.role, content: m.content };
    return {
      role: "user",
      content: [
        ...images.map(
          (img): Anthropic.Beta.BetaImageBlockParam => ({
            type: "image",
            source: { type: "base64", media_type: img.mediaType, data: Buffer.from(img.data).toString("base64") },
          }),
        ),
        ...(m.content ? [{ type: "text" as const, text: m.content }] : []),
      ],
    };
  });
}

/** Provider Claude API lewat SDK resmi (@anthropic-ai/sdk). */
export class AnthropicProvider implements AIProvider {
  readonly name = "anthropic" as const;
  readonly model: string;
  private readonly client: Anthropic;

  constructor(private readonly config: ApiConfig) {
    this.model = config.model;
    this.client = new Anthropic({
      ...(config.apiKey ? { apiKey: config.apiKey } : {}),
      timeout: config.timeoutMs,
      maxRetries: 2,
    });
  }

  private ctx(): AIErrorContext {
    return { provider: this.name, model: this.model, timeoutMs: this.config.timeoutMs };
  }

  async *chatStream(messages: ChatMessage[], system: string, opts: StreamOptions = {}): AsyncIterable<string> {
    const useFallback = FALLBACK_MODELS.has(this.model);
    // Dicatat dari event stream (bukan finalMessage) supaya tetap ada walau dihentikan di tengah jalan.
    const usage: AIUsage = {
      model: this.model,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: null,
    };
    let started = false;
    let produced = false;
    let stopReason: string | null = null;

    try {
      const stream = this.client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: this.config.maxTokens,
          system,
          messages: toParams(messages),
          // Cache otomatis pada blok terakhir: riwayat chat yang sama tidak dibayar penuh di giliran berikutnya.
          cache_control: { type: "ephemeral" },
          output_config: { effort: this.config.effort },
          ...(useFallback ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
        },
        { signal: opts.signal },
      );

      for await (const event of stream) {
        if (event.type === "message_start") {
          started = true;
          const u = event.message.usage;
          usage.model = event.message.model;
          usage.inputTokens = u.input_tokens;
          usage.cacheReadTokens = u.cache_read_input_tokens ?? 0;
          usage.cacheWriteTokens = u.cache_creation_input_tokens ?? 0;
          usage.outputTokens = u.output_tokens;
        } else if (event.type === "message_delta") {
          usage.outputTokens = event.usage.output_tokens;
          stopReason = event.delta.stop_reason ?? stopReason;
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta" && event.delta.text) {
          produced = true;
          yield event.delta.text;
        }
      }
    } catch (err) {
      if (opts.signal?.aborted) return;
      throw toAIError(err, this.ctx());
    } finally {
      if (started) opts.onUsage?.(usage);
    }

    if (opts.signal?.aborted) return;
    if (stopReason === "refusal") {
      throw new AIError("refusal", userMessage("refusal", this.ctx()), "stop_reason=refusal");
    }
    if (!produced) throw new AIError("invalid_output", userMessage("invalid_output", this.ctx()), "Jawaban kosong");
  }

  async chatJSON<T>(messages: ChatMessage[], system: string, schema: z.ZodType<T>, opts: JSONOptions = {}): Promise<T> {
    const useFallback = FALLBACK_MODELS.has(this.model);
    let message;
    try {
      // Streaming + finalMessage(): mencegah timeout HTTP untuk jawaban panjang.
      const stream = this.client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: this.config.maxTokens,
          system,
          messages: toParams(messages),
          output_config: { effort: opts.effort ?? this.config.effort, format: betaZodOutputFormat(schema) },
          ...(useFallback ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
        },
        { signal: opts.signal },
      );
      message = await stream.finalMessage();
    } catch (err) {
      throw toAIError(err, this.ctx());
    }

    opts.onUsage?.({
      model: message.model,
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      costUsd: null,
    });
    if (message.stop_reason === "refusal") {
      throw new AIError("refusal", userMessage("refusal", this.ctx()), "stop_reason=refusal");
    }
    if (message.stop_reason === "max_tokens") {
      throw new AIError("invalid_output", userMessage("invalid_output", this.ctx()), "stop_reason=max_tokens");
    }
    const parsed = message.parsed_output;
    if (parsed == null) {
      throw new AIError("invalid_output", userMessage("invalid_output", this.ctx()), "parsed_output kosong");
    }
    return parsed as T;
  }
}
