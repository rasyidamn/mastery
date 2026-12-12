"use client";

import { MoreHorizontal, PencilLine } from "lucide-react";
import { useState } from "react";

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
 * tombol "⋯" sebelum dialog menangkapnya.
 */
export function NodeActionsMenu({ nodeId, status }: { nodeId: string; status: NodeStatus }) {
  const [open, setOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Tindakan lain" className="shrink-0">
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
      <StatusDialog nodeId={nodeId} status={status} open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  );
}
