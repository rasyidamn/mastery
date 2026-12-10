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
];

export function priceFor(model: string): ModelPrice | null {
  // Prefix terpanjang dulu (claude-opus-5-5 sebelum claude-opus-5).
  const match = [...PRICES].sort((a, b) => b[0].length - a[0].length).find(([prefix]) => model.startsWith(prefix));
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
