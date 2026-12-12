import { ChevronDown, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SectionProps = {
  /** Anchor halaman (dipakai untuk link antarhalaman, mis. id="catatan"). */
  id?: string;
  /** Ikon kecil di kiri judul. */
  icon?: LucideIcon;
  title: string;
  /** Badge jumlah di samping judul. */
  count?: number;
  /** Aksi di kanan header (mis. tombol "Sesi baru"). */
  action?: ReactNode;
  /**
   * Mode collapsible via native `<details>`/`<summary>`: tanpa JS, tetap Server Component,
   * isi tetap bisa ditemukan Ctrl-F dan tetap bisa jadi target anchor.
   */
  collapsible?: boolean;
  /** Hanya untuk `collapsible`: terbuka saat pertama dirender (default tertutup). */
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
};

/** Header section konsisten untuk seluruh aplikasi. */
export function Section({
  id,
  icon: Icon,
  title,
  count,
  action,
  collapsible = false,
  defaultOpen = false,
  className,
  children,
}: SectionProps) {
  const heading = <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>;
  const countBadge =
    count === undefined ? null : (
      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
        {count}
      </span>
    );
  const iconEl = Icon ? <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null;

  if (!collapsible) {
    return (
      <section id={id} className={cn("space-y-3", className)}>
        <div className="flex items-center gap-2">
          {iconEl}
          {heading}
          {countBadge}
          {action ? <span className="ml-auto">{action}</span> : null}
        </div>
        {children}
      </section>
    );
  }

  return (
    <details id={id} open={defaultOpen || undefined} className={cn("group", className)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {iconEl}
        {heading}
        {countBadge}
        {action ? <span className="ml-auto">{action}</span> : null}
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180",
            !action && "ml-auto",
          )}
          aria-hidden
        />
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}
