import { BLOOM_LABELS, type BloomLevel } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";

/** Chip kecil level Bloom sebuah capaian. */
export function BloomBadge({ level, className }: { level: BloomLevel; className?: string }) {
  return (
    <span
      title="Level Bloom"
      className={cn(
        "inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      {BLOOM_LABELS[level]}
    </span>
  );
}
