"use client";

import { MoreHorizontal, PencilLine } from "lucide-react";
import { useRef, useState } from "react";

import { StatusDialog } from "@/components/roadmap/status-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NodeStatus } from "@/lib/roadmap/constants";

/**
 * Menu "⋯" untuk aksi sekunder di header halaman node. Dialog harus menjadi sibling DI LUAR
 * `DropdownMenuContent`: portal dialog di dalam konten menu tetap dianggap "di dalam menu"
 * oleh Radix (pohon React), sehingga menu tidak menutup saat dialog terbuka. Item menu
 * menutup menu dulu; dialog dibuka satu tick kemudian supaya fokus sempat kembali ke
 * tombol "⋯" sebelum dialog menangkapnya. Saat dialog ditutup, fokus dikembalikan eksplisit
 * ke tombol "⋯" lewat `onCloseAutoFocus` (tanpa DialogTrigger, bawaan Radix jatuh ke <body>),
 * dan dialog di-remount (`key`) tiap kali dibuka supaya state form selalu segar.
 */
export function NodeActionsMenu({ nodeId, status }: { nodeId: string; status: NodeStatus }) {
  const [open, setOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button ref={triggerRef} variant="outline" size="icon" aria-label="Tindakan lain" className="shrink-0">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            onSelect={() => {
              setOpen(false);
              setTimeout(() => setDialogOpen(true), 0);
            }}
          >
            <PencilLine />
            Ubah status
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <StatusDialog
        key={dialogOpen ? "buka" : "tutup"}
        nodeId={nodeId}
        status={status}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          triggerRef.current?.focus();
        }}
      />
    </>
  );
}
