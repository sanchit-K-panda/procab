import { motion } from "framer-motion";
import { ArrowUpRight, GripVertical, Minus } from "lucide-react";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { cn } from "@/lib/utils";
import { LAYER_FADE, TAP_SPRING, type OverlayMetrics } from "./types";

interface OverlayPillProps {
  readonly active: boolean;
  readonly surfaceLabel: string;
  readonly typingActive: boolean;
  readonly metrics: OverlayMetrics;
  readonly onOpenCard: () => void;
  readonly onOpenStudio: () => void;
  readonly onCollapseToOrb: () => void;
}

export function OverlayPill({
  active,
  surfaceLabel,
  typingActive,
  metrics,
  onOpenCard,
  onOpenStudio,
  onCollapseToOrb,
}: OverlayPillProps) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: active ? 1 : 0, scale: active ? 1 : 0.92 }}
      transition={LAYER_FADE}
      style={{ visibility: active ? "visible" : "hidden" }}
      className={cn(
        "absolute inset-0 flex select-none items-center gap-1.5 px-2",
        active ? "pointer-events-auto z-10" : "pointer-events-none z-0",
      )}
    >
      <div
        className={cn(
          "flex h-8 w-5 shrink-0 cursor-grab items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--paper-dim)] active:cursor-grabbing",
          active && "app-drag-region",
        )}
        aria-label="Drag status pill"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </div>

      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        transition={TAP_SPRING}
        onClick={onOpenCard}
        className="app-no-drag flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
        aria-label="Open full quick-fix editor"
      >
        <CrayonCursorMark size={28} className="shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col leading-none">
          <span className="font-display flex items-center gap-1.5 truncate text-[10.5px] font-black uppercase tracking-tight text-[var(--ink)]">
            <span className="truncate">{surfaceLabel || "PROCAB"}</span>
            {typingActive && (
              <motion.span
                initial={{ scale: 0.6, opacity: 0.4 }}
                animate={{ scale: 1.15, opacity: 1 }}
                transition={{ duration: 0.3, repeat: 1, repeatType: "reverse" }}
                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: metrics.badgeColor }}
              />
            )}
          </span>
          <span className="mt-0.5 flex items-center gap-1 font-mono text-[8.5px] font-black uppercase text-[var(--ink-soft)]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--red)]" />
            {metrics.redCount}
            <span className="inline-block h-1.5 w-1.5 rounded-full border border-[var(--ink)]/40 bg-[#FFD600]" />
            {metrics.yellowCount}
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
            {metrics.greenCount}
          </span>
        </div>

        <span
          className="rounded-full border-2 border-[var(--ink)] px-1.5 py-0.5 font-mono text-[11px] font-black tabular-nums leading-none text-white"
          style={{
            background: !metrics.hasText ? "#5A564F" : metrics.scoreStrong ? "#16A34A" : "#E61E14",
          }}
        >
          {metrics.hasText ? metrics.score : "--"}
        </span>
        <span
          className={cn(
            "rounded-full border-2 border-[var(--ink)] px-1.5 py-0.5 font-mono text-[8.5px] font-black uppercase leading-none",
            metrics.fixCount > 0 ? "bg-[#FFD600] text-[#0D0D0D]" : "bg-[#16A34A] text-white",
          )}
        >
          {metrics.fixCount > 0 ? `${metrics.fixCount}!` : "OK"}
        </span>
      </motion.button>

      <button
        type="button"
        onClick={onOpenStudio}
        className="app-no-drag grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border border-transparent text-[var(--ink-muted)] hover:border-[var(--ink)] hover:bg-[var(--paper-dim)] hover:text-[var(--ink)]"
        aria-label="Open full Procab Studio"
      >
        <ArrowUpRight className="h-3.5 w-3.5 stroke-[2.5]" />
      </button>

      <button
        type="button"
        onClick={onCollapseToOrb}
        className="app-no-drag grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border border-transparent text-[var(--ink-muted)] hover:border-[var(--ink)] hover:bg-[var(--paper-dim)] hover:text-[var(--ink)]"
        aria-label="Collapse to cursor orb"
      >
        <Minus className="h-3 w-3 stroke-[3]" />
      </button>
    </motion.div>
  );
}
