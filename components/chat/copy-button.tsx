"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";

export function CopyButton({
  text,
  label = "Salin",
  className,
  showLabel = false,
}: {
  text: string;
  label?: string;
  className?: string;
  showLabel?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const onClick = async () => {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else {
      toast.error("Gagal menyalin ke clipboard.");
    }
  };
  const icon = copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />;

  if (showLabel) {
    return (
      <Button type="button" variant="ghost" size="xs" className={className} onClick={onClick}>
        {icon}
        {copied ? "Tersalin" : label}
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn("text-muted-foreground", className)}
          onClick={onClick}
          aria-label={label}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{copied ? "Tersalin" : label}</TooltipContent>
    </Tooltip>
  );
}
