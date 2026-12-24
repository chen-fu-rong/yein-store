import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em]",
  {
    variants: {
      tone: {
        neutral: "border-line-strong bg-surface-muted text-ink-soft",
        brass: "border-brass/35 bg-brass-soft text-brass-strong",
        emerald: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
        amber: "border-amber-500/35 bg-amber-500/10 text-amber-200",
        sky: "border-sky-500/35 bg-sky-500/10 text-sky-300",
        indigo: "border-indigo-500/35 bg-indigo-500/10 text-indigo-300",
        rose: "border-rose-500/35 bg-rose-500/10 text-rose-300",
        ivory: "border-ink/20 bg-ink text-paper",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
