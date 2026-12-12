import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type EmptyStateProps = {
  icon?: LucideIcon;
  /** Satu kalimat pendek. */
  children: ReactNode;
  /** Aksi opsional, mis. tombol kecil. */
  action?: ReactNode;
  className?: string;
};

/** Empty state ringkas: ikon + satu kalimat + aksi opsional. */
export function EmptyState({ icon: Icon, children, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn("flex items-center gap-2.5 rounded-xl border border-dashed p-3 text-sm text-muted-foreground", className)}
    >
      {Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null}
      <p className="min-w-0 flex-1">{children}</p>
      {action ? <span className="shrink-0">{action}</span> : null}
    </div>
  );
}
