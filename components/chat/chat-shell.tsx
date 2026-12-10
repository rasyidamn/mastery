import type { ReactNode } from "react";

/** Kerangka halaman chat: memenuhi tinggi layar (keluar dari padding layout). */
export function ChatShell({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div className="-m-4 flex h-[calc(100svh-3rem)] flex-col sm:-m-6 md:-m-8 md:h-svh">
      {header ? (
        <div className="flex min-h-14 items-center border-b bg-background/80 px-4 py-2 backdrop-blur md:px-6">
          <div className="w-full">{header}</div>
        </div>
      ) : null}
      {children}
    </div>
  );
}
