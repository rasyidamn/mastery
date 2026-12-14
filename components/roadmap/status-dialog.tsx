"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { NODE_STATUSES, NODE_STATUS_LABELS, type NodeStatus } from "@/lib/roadmap/constants";
import { cn } from "@/lib/utils";
import { setNodeStatusManual } from "@/server/actions/roadmaps";

import { STATUS_STYLES } from "./status";

/**
 * Dialog ubah status manual (SPEC §7: wajib alasan, tercatat di riwayat). Dikontrol pemanggil
 * (open/onOpenChange) — dibuka lewat menu "⋯" di halaman node, bukan lewat tombol sendiri.
 * Pemanggil memasang `key` berdasarkan open supaya state form segar setiap kali dibuka.
 */
export function StatusDialog({
  nodeId,
  status,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  nodeId: string;
  status: NodeStatus;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Diteruskan ke DialogContent. Tanpa DialogTrigger, pemulihan fokus bawaan Radix jatuh ke
   * <body>; pemanggil memakai ini untuk mengembalikan fokus ke pemicunya sendiri.
   */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const [next, setNext] = useState<NodeStatus>(status);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const requestChange = (o: boolean) => {
    if (pending) return;
    onOpenChange(o);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (next === status) return setError("Pilih status yang berbeda dari status sekarang.");
    if (!reason.trim()) return setError("Tulis alasan perubahan status.");
    startTransition(async () => {
      const res = await setNodeStatusManual({ nodeId, status: next, reason });
      if (!res.ok) return setError(res.error);
      toast.success(`Status diubah menjadi ${NODE_STATUS_LABELS[next]}.`);
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={requestChange}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Ubah status secara manual</DialogTitle>
            <DialogDescription>
              Biasanya status berubah otomatis dari hasil uji akhir. Perubahan manual wajib diberi alasan dan tercatat di
              riwayat.
            </DialogDescription>
          </DialogHeader>

          <div role="radiogroup" aria-label="Status baru" className="grid grid-cols-2 gap-2">
            {NODE_STATUSES.map((s) => {
              const Icon = STATUS_STYLES[s].icon;
              const active = next === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setNext(s);
                    setError(null);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    active ? cn("ring-1 ring-inset", STATUS_STYLES[s].badge) : "hover:bg-muted/60",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>
                    {NODE_STATUS_LABELS[s]}
                    {s === status ? <span className="block text-xs text-muted-foreground">sekarang</span> : null}
                  </span>
                </button>
              );
            })}
          </div>

          <Field data-invalid={!!error && !reason.trim()}>
            <FieldLabel htmlFor="status-reason">Alasan</FieldLabel>
            <Textarea
              id="status-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder="Mis. sudah menguasai materi ini dari pekerjaan sehari-hari"
              rows={3}
              maxLength={1000}
              aria-invalid={!!error && !reason.trim()}
            />
            <FieldDescription>Alasan disimpan bersama perubahan ini.</FieldDescription>
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => requestChange(false)} disabled={pending}>
              Batal
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
