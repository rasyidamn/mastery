import { percent, type Progress } from "@/lib/roadmap/progress";
import { cn } from "@/lib/utils";

export function ProgressBar({ progress, label, className }: { progress: Progress; label: string; className?: string }) {
  const value = percent(progress);
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">
          {progress.done}/{progress.total} · {value}%
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
      >
        <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
