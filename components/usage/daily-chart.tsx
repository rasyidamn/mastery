"use client";

import { useState } from "react";

import { formatTokens, formatUsd } from "@/lib/ai/pricing";
import { cn } from "@/lib/utils";

export type DailyPoint = { day: string; cost: number; calls: number; tokens: number };

const dayLabel = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const parse = (day: string) => new Date(`${day}T00:00:00Z`);

/** Pembulatan atas skala sumbu-y ke angka "enak" (1, 1.5, 2, … × 10^n). */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (value <= m * exp) return m * exp;
  return 10 * exp;
}

/**
 * Biaya harian 30 hari (satu seri: tanpa legenda, judul yang menamai).
 * Batang tipis berujung bulat 4px di atas garis dasar, celah 2px, grid samar;
 * tooltip saat hover/fokus dengan area sentuh setinggi kolom. Angka lengkap ada di tabel di bawahnya.
 */
export function DailyChart({ points }: { points: DailyPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...points.map((p) => p.cost)));
  const ticks = [max, max / 2, 0];
  const hovered = active === null ? null : points[active];

  return (
    <figure className="space-y-2">
      <div className="relative flex h-48 gap-2">
        <div className="flex w-14 shrink-0 flex-col justify-between text-right text-[0.7rem] text-muted-foreground tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {formatUsd(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {ticks.map((t, i) => (
            <div
              key={t}
              className={cn("pointer-events-none absolute inset-x-0 border-t", i === ticks.length - 1 ? "border-border" : "border-border/50 border-dashed")}
              style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
              aria-hidden
            />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]" onMouseLeave={() => setActive(null)}>
            {points.map((p, i) => (
              <button
                key={p.day}
                type="button"
                className="group relative flex h-full min-w-0 flex-1 items-end outline-none"
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                aria-label={`${fullDay.format(parse(p.day))}: ${formatUsd(p.cost)}, ${p.calls} panggilan`}
              >
                <span
                  className={cn(
                    "block w-full rounded-t-[4px] bg-primary transition-opacity",
                    active !== null && active !== i && "opacity-40",
                    "group-focus-visible:ring-2 group-focus-visible:ring-ring",
                  )}
                  style={{ height: p.cost > 0 ? `max(2px, ${(p.cost / max) * 100}%)` : 0 }}
                />
              </button>
            ))}
          </div>
          {hovered ? (
            <div
              role="status"
              className="pointer-events-none absolute -top-2 z-10 w-max -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
              style={{ left: `clamp(4.5rem, ${((active! + 0.5) / points.length) * 100}%, calc(100% - 4.5rem))` }}
            >
              <p className="font-medium">{fullDay.format(parse(hovered.day))}</p>
              <p className="tabular-nums">
                {formatUsd(hovered.cost)} · {hovered.calls} panggilan · {formatTokens(hovered.tokens)} token
              </p>
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex justify-between pl-16 text-[0.7rem] text-muted-foreground" aria-hidden>
        {points
          .filter((_, i) => (points.length - 1 - i) % 7 === 0)
          .map((p) => (
            <span key={p.day}>{dayLabel.format(parse(p.day))}</span>
          ))}
      </div>
    </figure>
  );
}
