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
      {/* Subtle ink ring only when live text updates arrive */}
      <AnimatePresence>
        {active && typingActive && (
          <motion.span
            key={pulseSeq}
            initial={{ scale: 0.96, opacity: 0.5 }}
            animate={{ scale: 1.18, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: SMOOTH_EASE }}
            className="pointer-events-none absolute -inset-[3px] rounded-full border-2 will-change-transform"
            style={{ borderColor: metrics.badgeColor }}
          />
        )}
      </AnimatePresence>

      {/* Minimal status dot only when actionable fixes are ready */}
      <AnimatePresence>
        {active && metrics.hasText && metrics.fixCount > 0 && (
          <motion.span
            key={`orb-dot-${metrics.badgeColor}`}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={LAYER_FADE}
            className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 h-3 w-3 rounded-full border-2 border-[var(--ink)]"
            style={{ background: metrics.badgeColor }}
          />
        )}
      </AnimatePresence>
    </>
  );
}

interface OverlayOrbInnerProps {
  readonly active: boolean;
  readonly onOpenPill: () => void;
}

/**
 * Fixed minimal resting pill with the Procab cursor logo centered in the middle.
 * Clicking opens the status pill and quick-fix window smoothly.
 */
export function OverlayOrbInner({ active, onOpenPill }: OverlayOrbInnerProps) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: active ? 1 : 0, scale: active ? 1 : 0.86 }}
      transition={LAYER_FADE}
      style={{ visibility: active ? "visible" : "hidden" }}
      className={cn(
        "app-no-drag absolute inset-0 grid place-items-center",
        active ? "pointer-events-auto z-10" : "pointer-events-none z-0",
      )}
    >
      <motion.button
        type="button"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.93 }}
        transition={TAP_SPRING}
        onClick={onOpenPill}
        className="app-no-drag grid h-full w-full cursor-pointer select-none place-items-center rounded-full transition-colors hover:bg-[var(--paper)]"
        aria-label="Open Procab status pill"
      >
        <CrayonCursorMark size={24} className="translate-x-[1px] translate-y-[1px]" />
      </motion.button>
    </motion.div>
  );
}
