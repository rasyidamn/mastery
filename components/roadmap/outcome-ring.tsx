import { cn } from "@/lib/utils";

type OutcomeRingProps = {
  done: number;
  total: number;
  className?: string;
};

/**
 * Ring progres mini "x/y capaian lulus" — conic-gradient murni CSS, aman untuk
 * Server Component (tanpa JS).
 */
export function OutcomeRing({ done, total, className }: OutcomeRingProps) {
  const angle = total > 0 ? Math.min(done / total, 1) * 360 : 0;
  return (
    <span
      role="img"
      aria-label={`${done} dari ${total} capaian lulus`}
      title={`${done}/${total} capaian lulus`}
      className={cn("relative inline-block size-6 shrink-0 rounded-full", className)}
      style={{ background: `conic-gradient(var(--primary) ${angle}deg, var(--muted) 0deg)` }}
    >
      <span className="absolute inset-[32%] rounded-full bg-background" aria-hidden />
    </span>
  );
}
