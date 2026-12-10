import { CheckCircle2, Circle, CircleDashed, Lock, RotateCcw } from "lucide-react";

import { NODE_STATUS_LABELS, type NodeStatus } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";

/** Warna status node (SPEC §11): abu belum mulai, biru sedang, hijau dikuasai, oranye perlu diulang. */
export const STATUS_STYLES: Record<NodeStatus, { badge: string; accent: string; icon: typeof Circle }> = {
  belum_mulai: {
    badge: "bg-muted text-muted-foreground ring-border",
    accent: "bg-zinc-300 dark:bg-zinc-600",
    icon: CircleDashed,
  },
  sedang_dipelajari: {
    badge: "bg-blue-500/10 text-blue-700 ring-blue-500/25 dark:text-blue-300",
    accent: "bg-blue-500",
    icon: Circle,
  },
  dikuasai: {
    badge: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
    accent: "bg-emerald-500",
    icon: CheckCircle2,
  },
  perlu_diulang: {
    badge: "bg-orange-500/10 text-orange-700 ring-orange-500/25 dark:text-orange-300",
    accent: "bg-orange-500",
    icon: RotateCcw,
  },
};

export function StatusBadge({ status, className }: { status: NodeStatus; className?: string }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        style.badge,
        className,
      )}
    >
      <style.icon className="size-3" aria-hidden />
      {NODE_STATUS_LABELS[status]}
    </span>
  );
}

export function LockedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground ring-1 ring-border ring-inset",
        className,
      )}
    >
      <Lock className="size-3" aria-hidden />
      Terkunci
    </span>
  );
}
