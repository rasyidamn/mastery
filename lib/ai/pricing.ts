/**
 * Tarif Claude API (USD per 1 juta token) untuk PERKIRAAN biaya di halaman Pemakaian.
 * Sumber: daftar model Anthropic (Desember 2026). Tulis cache = tulis cache 5 menit.
 * Perbarui tabel ini bila tarif berubah; model yang tidak dikenal ditampilkan tanpa biaya.
 */
export type ModelPrice = { input: number; output: number; cacheRead: number; cacheWrite: number };

const PRICES: [prefix: string, price: ModelPrice][] = [
  ["claude-fable-5-2", { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 }],
  ["claude-mythos-5-2", { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 }],
  ["claude-fable-5-1", { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 }],
  ["claude-opus-5-5", { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }],
  ["claude-opus-5", { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 }],
  ["claude-sonnet-5-5", { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }],
  ["claude-haiku-5-5", { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 }],

  // OpenCode Go (opencode.ai/docs/go, Desember 2026). Jatah Go dihitung dalam dolar dengan tarif ini.
  // Tulis cache yang tidak dicantumkan = tarif input.
  ["kimi-k3.1-pro", { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2 }],
  ["kimi-k3", { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3 }],
  ["glm-5.3", { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 1.4 }],
  ["glm-5.3-flash", { input: 0.15, output: 0.5, cacheRead: 0.03, cacheWrite: 0.15 }],
  ["deepseek-v4-pro", { input: 0.66, output: 1.98, cacheRead: 0.022, cacheWrite: 0.66 }],
  ["deepseek-v4.1-flash", { input: 0.15, output: 0.6, cacheRead: 0.003, cacheWrite: 0.15 }],
  ["qwen4-max", { input: 1.5, output: 4.5, cacheRead: 0.075, cacheWrite: 1.875 }],
  ["qwen3.8-max", { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 2.5 }],
  ["qwen3.8-flash", { input: 0.15, output: 0.47, cacheRead: 0.016, cacheWrite: 0.2 }],
  ["qwen3.7-plus", { input: 0.4, output: 1.6, cacheRead: 0.04, cacheWrite: 0.5 }],
  ["minimax-m3", { input: 0.3, output: 1.2, cacheRead: 0.06, cacheWrite: 0.3 }],
  ["minimax-m3.1-flash", { input: 0.15, output: 0.6, cacheRead: 0.015, cacheWrite: 0.15 }],
  ["mimo-v2.6-pro", { input: 0.435, output: 0.87, cacheRead: 0.003625, cacheWrite: 0.435 }],
  ["mimo-v2.6-flash", { input: 0.14, output: 0.28, cacheRead: 0.0028, cacheWrite: 0.14 }],
  ["hy4", { input: 0.834, output: 2.501, cacheRead: 0.042, cacheWrite: 0.834 }],
  ["longcat-2.5", { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0.3 }],
  ["step-5", { input: 1, output: 2.7, cacheRead: 0.1, cacheWrite: 1 }],
];

export function priceFor(model: string): ModelPrice | null {
  // Nama persis, atau nama + akhiran tanggal (claude-opus-5-20261001). Bukan prefix bebas:
  // "hy4-flash" tidak boleh memakai tarif "hy4", dan "kimi-k3.1-pro" bukan "kimi-k3".
  const id = model.trim().toLowerCase();
  const match = PRICES.find(([name]) => id === name || new RegExp(`^${name.replace(/[.]/g, "\\.")}-\\d{8}$`).test(id));
  return match?.[1] ?? null;
}

export type UsageTokens = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };

/** Perkiraan biaya dari token. null bila tarif model tidak diketahui. */
export function estimateCost(model: string, t: UsageTokens): number | null {
  const p = priceFor(model);
  if (!p) return null;
  return (t.inputTokens * p.input + t.outputTokens * p.output + t.cacheReadTokens * p.cacheRead + t.cacheWriteTokens * p.cacheWrite) / 1_000_000;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdSmall = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function formatUsd(value: number): string {
  return value > 0 && value < 0.1 ? usdSmall.format(value) : usd.format(value);
}

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
export function formatTokens(value: number): string {
  return compact.format(value);
}
