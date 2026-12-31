import { AnimatePresence, motion } from "framer-motion";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { cn } from "@/lib/utils";
import { LAYER_FADE, SMOOTH_EASE, TAP_SPRING, type OverlayMetrics } from "./types";

interface OverlayOrbProps {
  readonly active: boolean;
  readonly typingActive: boolean;
  readonly pulseSeq: number;
  readonly metrics: OverlayMetrics;
}

export function OverlayOrb({
  active,
  typingActive,
  pulseSeq,
  metrics,
}: OverlayOrbProps) {
  return (
    <>
      {/* Subtle concentric ink ring when live text updates arrive */}
      <AnimatePresence>
        {active && typingActive && (
          <motion.span
            key={pulseSeq}
            initial={{ scale: 0.96, opacity: 0.55 }}
            animate={{ scale: 1.34, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.72, ease: SMOOTH_EASE }}
            className="pointer-events-none absolute -inset-[3px] rounded-full border-2 will-change-transform"
            style={{ borderColor: metrics.badgeColor }}
          />
        )}
      </AnimatePresence>

      {/* Floating fix-count stamp outside clipped inner circle */}
      <AnimatePresence>
        {active && metrics.hasText && (
          <motion.span
            key={`orb-badge-${metrics.fixCount}`}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={LAYER_FADE}
            className="pointer-events-none absolute -top-1 -right-1 z-20 grid h-[21px] min-w-[21px] place-items-center rounded-full border-2 border-[var(--ink)] px-1 font-mono text-[9.5px] font-black leading-none"
            style={{ background: metrics.badgeColor, color: metrics.badgeFg }}
          >
            {metrics.fixCount > 0 ? metrics.fixCount : "✓"}
          </motion.span>
        )}
      </AnimatePresence>
    </>
  );
}

interface OverlayOrbInnerProps {
  readonly active: boolean;
  readonly onOpenPill: () => void;
}

export function OverlayOrbInner({ active, onOpenPill }: OverlayOrbInnerProps) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: active ? 1 : 0, scale: active ? 1 : 0.76 }}
      transition={LAYER_FADE}
      style={{ visibility: active ? "visible" : "hidden" }}
      className={cn(
        "absolute inset-0 grid place-items-center",
        active
          ? "app-drag-region pointer-events-auto z-10 cursor-grab active:cursor-grabbing"
          : "pointer-events-none z-0",
      )}
    >
      <motion.button
        type="button"
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.9 }}
        transition={TAP_SPRING}
        onClick={onOpenPill}
        className="app-no-drag grid h-[48px] w-[48px] cursor-pointer place-items-center rounded-full transition-colors hover:bg-[var(--paper)]"
        aria-label="Open Procab status pill"
      >
        <CrayonCursorMark size={38} />
      </motion.button>
    </motion.div>
  );
}
