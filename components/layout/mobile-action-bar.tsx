import type { ReactNode } from "react";

/**
 * Tambahkan class ini ke konten halaman agar bagian bawah tidak tertutup bar aksi.
 * Definisinya ada di `app/globals.css` (hanya ber efek di bawah breakpoint md).
 */
export const MOBILE_ACTION_BAR_PADDING = "pb-action-bar";

/** Bar aksi bawah, khusus mobile (di bawah md). Isi dengan tombol utama halaman. */
export function MobileActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 pt-2 pb-[calc(0.5rem+var(--safe-bottom))]">
        {children}
      </div>
    </div>
  );
}
