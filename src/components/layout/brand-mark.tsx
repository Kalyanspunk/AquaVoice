import { Mic2, Waves } from "lucide-react";

import { cn } from "@/lib/utils";

type BrandMarkProps = {
  compact?: boolean;
  className?: string;
};

export function BrandMark({ compact = false, className }: BrandMarkProps) {
  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <span className="relative grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-white shadow-sm">
        <Mic2 aria-hidden="true" className="size-5 -translate-y-0.5" />
        <Waves
          aria-hidden="true"
          className="absolute bottom-1.5 size-5 text-mint"
          strokeWidth={2.5}
        />
      </span>
      {!compact && (
        <span className="text-xl font-extrabold tracking-[-0.025em] text-ink">
          Aqua<span className="text-primary">Voice</span>
        </span>
      )}
    </div>
  );
}
