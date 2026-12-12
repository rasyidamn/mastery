"use client";

import { MoreHorizontal } from "lucide-react";
import { useState } from "react";

import { StatusDialog } from "@/components/roadmap/status-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { NodeStatus } from "@/lib/roadmap/constants";

/**
 * Menu "⋯" untuk aksi sekunder di header halaman node. `StatusDialog` adalah tombol mandiri,
 * jadi dipakai ulang apa adanya sebagai isi menu; menu ditutup paksa begitu fokus/interaksi
 * pindah ke dialog agar tidak menggantung di belakangnya.
 */
export function NodeActionsMenu({ nodeId, status }: { nodeId: string; status: NodeStatus }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Tindakan lain" className="shrink-0">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-44"
        onPointerDownOutside={() => setOpen(false)}
        onFocusOutside={() => setOpen(false)}
      >
        <StatusDialog nodeId={nodeId} status={status} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
