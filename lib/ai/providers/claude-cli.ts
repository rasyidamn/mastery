import "server-only";

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SECRET_ENV, type AIConfig } from "../config";
import { imagePlaceholder } from "../../attachments";
import { AIError, type AIErrorCode, type AIErrorContext, userMessage } from "../errors";
import { z } from "zod";

import { parseJsonFromText } from "../json";
import type { AIProvider, AIUsage, ChatImage, ChatMessage, JSONOptions, StreamOptions } from "../types";

/**
 * Provider Claude Code CLI (`claude -p`). HANYA untuk testing lokal: memakai login
 * Claude Code di mesin ini, bukan untuk backend produksi.
 *
 * Pengaman:
 *  - `--tools ""`: AI tidak bisa membaca file / menjalankan perintah.
 *  - `--strict-mcp-config` tanpa `--mcp-config`: tidak ada server MCP yang dimuat.
 *  - cwd folder kosong: CLAUDE.md / AGENTS.md proyek tidak ikut terbaca.
 *  - Env rahasia (API key, DATABASE_URL) tidak diteruskan ke proses anak.
 *  - Prompt dikirim lewat stdin, bukan argumen (tidak terlihat di daftar proses).
 */

const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
const KILL_GRACE_MS = 3000;

type CliConfig = Extract<AIConfig, { provider: "claude-cli" }>;

type CliResult = {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: string;
  modelUsage?: Record<string, unknown>;
  total_cost_usd?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
};

type PromptPart = string | ChatImage;

/**
 * Riwayat percakapan → potongan prompt berurutan (teks & gambar). Gambar disisipkan
 * di dalam pesan pemiliknya agar AI tahu gambar mana milik pesan yang mana.
 */
function transcriptParts(messages: ChatMessage[]): PromptPart[] {
  const own = (m: ChatMessage): PromptPart[] => {
    const images = m.images ?? [];
    return images.length ? [...images, m.content] : [m.content];
  };
  if (messages.length === 1 && messages[0].role === "user") return own(messages[0]);
  const parts: PromptPart[] = [
    [
      "Berikut riwayat percakapan sejauh ini. Balas pesan TERAKHIR dari user sebagai asisten.",
      "Tulis hanya isi balasanmu, tanpa label peran dan tanpa tag XML.",
      "",
      "<riwayat>",
    ].join("\n"),
  ];
  messages.forEach((m, i) => {
    parts.push(`${i ? "\n\n" : "\n"}<pesan peran="${m.role === "user" ? "user" : "asisten"}">\n`);
    if (m.images?.length) parts.push(`(${m.images.length} gambar terlampir:)\n`, ...m.images, "\n");
    parts.push(`${m.content}\n</pesan>`);
  });
  parts.push("\n</riwayat>");
  return parts;
}

/** Riwayat percakapan → satu prompt teks (gambar diganti teks penanda). */
export function formatTranscript(messages: ChatMessage[]): string {
  const plain = messages.map((m) => ({
    ...m,
    images: undefined,
    content: [m.content, imagePlaceholder(m.images?.length ?? 0)].filter(Boolean).join("\n\n"),
  }));
  return transcriptParts(plain)
    .filter((p): p is string => typeof p === "string")
    .join("");
}

/** Satu baris NDJSON untuk `--input-format stream-json`: pesan user berisi blok teks & gambar. */
function streamJsonInput(messages: ChatMessage[]): string {
  const content: Array<
    | { type: "text"; text: string }
    | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  > = [];
  for (const part of transcriptParts(messages)) {
    if (typeof part === "string") {
      const last = content.at(-1);
      if (last?.type === "text") last.text += part;
      else if (part) content.push({ type: "text", text: part });
    } else {
      content.push({
        type: "image",
        source: { type: "base64", media_type: part.mediaType, data: Buffer.from(part.data).toString("base64") },
      });
    }
  }
  const blocks = content.filter((b) => b.type !== "text" || b.text.trim());
  return `${JSON.stringify({ type: "user", message: { role: "user", content: blocks } })}\n`;
}

/**
 * Kadang jawaban CLI dibungkus satu tag XML tak dikenal (mis. <presence>…</presence>): buang tag pembuka di awal jawaban dan tag
 * penutupnya di akhir, sambil tetap mengalirkan teks di tengahnya.
 */
class StrayTagFilter {
  private buf = "";
  private mode: "probe" | "tagged" | "plain" = "probe";
  private tag = "";

  push(text: string): string {
    this.buf += text;
    if (this.mode === "plain") return this.take();
    if (this.mode === "probe") {
      const lead = this.buf.trimStart();
      if (!lead) return "";
      if (!lead.startsWith("<")) {
        this.mode = "plain";
        return this.take();
      }
      const m = this.buf.match(/^\s*<([a-z][a-z_-]*)>\s*/);
      if (m) {
        this.mode = "tagged";
        this.tag = m[1];
        this.buf = this.buf.slice(m[0].length);
      } else if (lead.includes(">") || lead.length > 40) {
        this.mode = "plain";
        return this.take();
      } else {
        return "";
      }
    }
    // tagged: tahan beberapa karakter terakhir yang mungkin berisi </tag>.
    const keep = this.tag.length + 8;
    if (this.buf.length <= keep) return "";
    const out = this.buf.slice(0, -keep);
    this.buf = this.buf.slice(-keep);
    return out;
  }

  end(): string {
    if (this.mode === "tagged") {
      const closing = new RegExp(`\\s*</${this.tag}>\\s*$`);
      return this.take().replace(closing, "");
    }
    return this.take();
  }

  private take(): string {
    const out = this.buf;
    this.buf = "";
    return out;
  }
}

function classifyCliText(text: string): AIErrorCode {
  if (/not logged in|\/login|invalid api key|unauthori[sz]ed|authentication|oauth|401/i.test(text)) return "auth";
  if (/rate.?limit|usage limit|429|quota/i.test(text)) return "rate_limit";
  if (/overloaded|529|503|unavailable/i.test(text)) return "unavailable";
  if (/issue with the selected model/i.test(text) || (/model/i.test(text) && /not.?found|not exist|invalid|unknown|not available|404/i.test(text))) {
    return "model_not_found";
  }
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|network|fetch failed/i.test(text)) return "network";
  return "unknown";
}

export class ClaudeCliProvider implements AIProvider {
  readonly name = "claude-cli" as const;
  private resolvedModel: string | null = null;
  private readonly cwd: string;

  constructor(private readonly config: CliConfig) {
    this.cwd = join(tmpdir(), "mastery-claude-cli");
    mkdirSync(this.cwd, { recursive: true });
  }

  /** AI_MODEL bila diisi; bila kosong, model yang dilaporkan CLI pada panggilan terakhir. */
  get model(): string {
    return this.config.model ?? this.resolvedModel ?? "default";
  }

  private ctx(): AIErrorContext {
    return { provider: this.name, model: this.model, timeoutMs: this.config.timeoutMs };
  }

  private fail(code: AIErrorCode, detail: string): AIError {
    return new AIError(code, userMessage(code, this.ctx()), detail.slice(0, 2000));
  }

  private args(format: "stream-json", system?: string, streamInput = false): string[] {
    const args = [
      "-p",
      "--output-format", format,
      "--tools", "",
      "--no-session-persistence",
      "--max-turns", "1",
      "--strict-mcp-config",
      "--disable-slash-commands",
    ];
    // stream-json di mode -p mewajibkan --verbose; partial messages = potongan teks realtime.
    if (format === "stream-json") args.push("--verbose", "--include-partial-messages");
    // Prompt berisi gambar: kirim sebagai pesan JSON (blok teks + gambar base64) lewat stdin.
    if (streamInput) args.push("--input-format", "stream-json");
    if (system) args.push("--system-prompt", system);
    if (this.config.model) args.push("--model", this.config.model);
    return args;
  }

  private env(): NodeJS.ProcessEnv {
    const env = { ...process.env };
    for (const key of SECRET_ENV) delete env[key];
    return env;
  }

  private resultError(parsed: CliResult | null, code: number | null, signal: NodeJS.Signals | null, stderr: string, stdoutTail: string): AIError {
    const info = [
      `exit=${code ?? "null"}${signal ? ` signal=${signal}` : ""}`,
      parsed?.subtype ? `subtype=${parsed.subtype}` : "",
      parsed?.result ? `result=${parsed.result}` : "",
      stderr.trim() ? `stderr=${stderr.trim()}` : "",
      !parsed && stdoutTail.trim() ? `stdout=${stdoutTail.trim().slice(0, 500)}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    if (!parsed && code === 0) return this.fail("invalid_output", `Output CLI tidak lengkap · ${info}`);
    return this.fail(classifyCliText(`${parsed?.result ?? ""} ${stderr}`), info);
  }

  /** CLI tidak punya structured output: skema JSON ditulis di system prompt, lalu jawaban divalidasi Zod. */
  async chatJSON<T>(messages: ChatMessage[], system: string, schema: z.ZodType<T>, opts: JSONOptions = {}): Promise<T> {
    const jsonSchema = JSON.stringify(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }));
    const fullSystem = `${system}\n\nBalas HANYA dengan satu objek JSON yang valid sesuai JSON Schema berikut, tanpa teks lain dan tanpa blok kode:\n${jsonSchema}`;
    let text = "";
    for await (const delta of this.chatStream(messages, fullSystem, opts)) text += delta;
    if (opts.signal?.aborted) throw this.fail("unknown", "Dibatalkan");
    return parseJsonFromText(text, schema, this.ctx());
  }

  /** Streaming lewat `--output-format stream-json --include-partial-messages`. */
  async *chatStream(
    messages: ChatMessage[],
    system: string,
    opts: StreamOptions = {},
  ): AsyncIterable<string> {
    if (opts.signal?.aborted) return;
    const queue: string[] = [];
    let finished = false;
    let failure: AIError | null = null;
    let aborted = false;
    let timedOut = false;
    let wake: (() => void) | null = null;
    const notify = () => {
      wake?.();
      wake = null;
    };
    const filter = new StrayTagFilter();
    let produced = false;
    const emit = (text: string) => {
      if (!text) return;
      produced = true;
      queue.push(text);
      notify();
    };

    const withImages = messages.some((m) => m.images?.length);
    const child = spawn("claude", this.args("stream-json", system, withImages), {
      cwd: this.cwd,
      env: this.env(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stop = (sig: NodeJS.Signals) => {
      if (child.exitCode === null && child.signalCode === null) child.kill(sig);
    };
    const killHard = () => setTimeout(() => stop("SIGKILL"), KILL_GRACE_MS).unref();

    const timer = setTimeout(() => {
      timedOut = true;
      stop("SIGTERM");
      killHard();
    }, this.config.timeoutMs);
    const onAbort = () => {
      aborted = true;
      stop("SIGTERM");
      killHard();
      notify();
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    let lineBuf = "";
    let total = 0;
    let stderr = "";
    let result: CliResult | null = null;
    const handleLine = (line: string) => {
      if (!line.trim()) return;
      let o: {
        type?: string;
        subtype?: string;
        model?: string;
        event?: { type?: string; delta?: { type?: string; text?: string } };
      } & CliResult;
      try {
        o = JSON.parse(line);
      } catch {
        return;
      }
      if (o.type === "system" && o.subtype === "init" && o.model) this.resolvedModel = o.model;
      else if (o.type === "stream_event" && o.event?.type === "content_block_delta" && o.event.delta?.type === "text_delta") {
        emit(filter.push(o.event.delta.text ?? ""));
      } else if (o.type === "result") {
        result = o;
        if (o.usage) {
          const usage: AIUsage = {
            model: this.model,
            inputTokens: o.usage.input_tokens ?? 0,
            outputTokens: o.usage.output_tokens ?? 0,
            cacheReadTokens: o.usage.cache_read_input_tokens ?? 0,
            cacheWriteTokens: o.usage.cache_creation_input_tokens ?? 0,
            costUsd: typeof o.total_cost_usd === "number" ? o.total_cost_usd : null,
          };
          if (o.modelUsage) usage.model = Object.keys(o.modelUsage)[0] ?? usage.model;
          opts.onUsage?.(usage);
        }
        if (o.modelUsage) {
          const model = Object.keys(o.modelUsage)[0];
          if (model) this.resolvedModel = model;
        }
      }
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      total += chunk.length;
      if (total > MAX_OUTPUT_BYTES) {
        failure ??= this.fail("invalid_output", "Output CLI melebihi batas 5 MB");
        stop("SIGKILL");
        return;
      }
      lineBuf += chunk;
      const lines = lineBuf.split("\n");
      lineBuf = lines.pop() ?? "";
      lines.forEach(handleLine);
    });
    child.stderr.on("data", (chunk: string) => {
      if (stderr.length < 20_000) stderr += chunk;
    });
    child.on("error", (err: NodeJS.ErrnoException) => {
      failure ??=
        err.code === "ENOENT"
          ? this.fail("cli_not_found", "spawn claude ENOENT")
          : this.fail("unknown", `spawn error: ${err.message}`);
      finished = true;
      clearTimeout(timer);
      notify();
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      handleLine(lineBuf);
      emit(filter.end());
      if (!failure && !aborted) {
        const r = result as CliResult | null;
        if (timedOut) failure = this.fail("timeout", `CLI dihentikan setelah ${this.config.timeoutMs} ms`);
        else if (code !== 0 || !r || r.is_error || (r.subtype && r.subtype !== "success")) {
          failure = this.resultError(r, code, signal, stderr, lineBuf);
        } else if (!produced) failure = this.fail("invalid_output", "Jawaban kosong");
      }
      finished = true;
      notify();
    });
    child.stdin.on("error", () => {
      /* EPIPE bila proses keluar lebih dulu; ditangani di 'close'. */
    });
    child.stdin.end(withImages ? streamJsonInput(messages) : formatTranscript(messages));

    try {
      while (true) {
        if (queue.length) {
          yield queue.shift()!;
          continue;
        }
        if (finished || aborted) break;
        await new Promise<void>((resolve) => (wake = resolve));
      }
    } finally {
      // Konsumen berhenti lebih awal (mis. error di pemanggil): jangan tinggalkan proses.
      if (!finished) {
        stop("SIGTERM");
        killHard();
      }
      clearTimeout(timer);
    }
    if (aborted) return;
    if (failure) throw failure;
  }
}
