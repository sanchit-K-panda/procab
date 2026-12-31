import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OverlayCard } from "./overlay/OverlayCard";
import { OverlayOrb, OverlayOrbInner } from "./overlay/OverlayOrb";
import { OverlayPill } from "./overlay/OverlayPill";
import {
  CARD_ENTER_SPRING,
  CARD_EXIT_EASE,
  CARD_SIZE,
  DOCK_SIZE,
  DOCK_SPRING,
  SMOOTH_EASE,
} from "./overlay/types";
import { useOverlayController } from "./overlay/useOverlayController";

export function OverlayWidget() {
  const ctrl = useOverlayController();
  const isCard = ctrl.stage === "card";
  const lastCompactRef = useRef<"orb" | "pill">(ctrl.stage === "pill" ? "pill" : "orb");
  if (ctrl.stage === "orb" || ctrl.stage === "pill") {
    lastCompactRef.current = ctrl.stage;
  }
  const dockMode = lastCompactRef.current;
  const dockDims = DOCK_SIZE[dockMode];

  // Keep dock visible briefly during the 130ms tuck-away fade so pill -> card never snaps off abruptly.
  const [dockVisible, setDockVisible] = useState(!isCard);
  useEffect(() => {
    if (!isCard) {
      setDockVisible(true);
      return;
    }
    const t = setTimeout(() => setDockVisible(false), 140);
    return () => clearTimeout(t);
  }, [isCard]);

  // Two cleanly separated GPU-composited layers anchored at bottom-center inside ONE fixed transparent HWND:
  // 1) Compact Dock morphs smoothly between the 62x62 Orb and 274x54 Pill with zero CodeMirror inside.
  // 2) Full Quick-Fix Card pops smoothly from bottom-center using ONLY GPU transform + opacity (60-120 FPS, zero reflow/resize).
  const overlayStageView = (
    <div
      style={{ width: CARD_SIZE.w, height: CARD_SIZE.h }}
      className="pointer-events-none relative flex shrink-0 items-end justify-center overflow-visible"
    >
      {/* Layer A: Compact Dock (Orb <-> Pill) */}
      <motion.div
        initial={false}
        animate={
          isCard
            ? { opacity: 0, scale: 0.92, y: 8 }
            : { opacity: 1, scale: 1, y: 0 }
        }
        transition={isCard ? { duration: 0.13, ease: SMOOTH_EASE } : DOCK_SPRING}
        style={{
          transformOrigin: "50% 100%",
          visibility: dockVisible ? "visible" : "hidden",
        }}
        onMouseEnter={ctrl.handleSurfaceEnter}
        onMouseMove={ctrl.handleSurfaceMove}
        onMouseLeave={ctrl.handleSurfaceLeave}
        className={cn(
          "relative z-10 shrink-0 overflow-visible will-change-transform",
          isCard ? "pointer-events-none" : "pointer-events-auto",
        )}
      >
        <motion.div
          initial={false}
          animate={{ width: dockDims.w, height: dockDims.h, borderRadius: dockDims.r }}
          transition={DOCK_SPRING}
          className="relative overflow-visible"
        >
          <OverlayOrb
            active={ctrl.stage === "orb"}
            typingActive={ctrl.typingActive}
            pulseSeq={ctrl.pulseSeq}
            metrics={ctrl.metrics}
          />

          <motion.div
            initial={false}
            animate={{ borderRadius: dockDims.r }}
            transition={DOCK_SPRING}
            className="relative h-full w-full overflow-hidden border-[2.5px] border-[var(--ink)] bg-white text-[var(--ink)] shadow-[3px_4px_0px_#0D0D0D]"
          >
            <OverlayOrbInner
              active={ctrl.stage === "orb"}
              onOpenPill={() => ctrl.transitionToStage("pill")}
            />
            <OverlayPill
              active={ctrl.stage === "pill"}
              surfaceLabel={ctrl.surfaceLabel}
              typingActive={ctrl.typingActive}
              metrics={ctrl.metrics}
              onOpenCard={() => ctrl.transitionToStage("card")}
              onOpenStudio={() => void ctrl.handleOpenStudio()}
              onCollapseToOrb={() => ctrl.transitionToStage("orb")}
            />
          </motion.div>
        </motion.div>
      </motion.div>

      {/* Layer B: Pre-mounted Full Quick-Fix Editor Card (GPU transform + opacity only) */}
      {ctrl.cardMounted && (
        <motion.div
          initial={false}
          animate={
            isCard
              ? { opacity: 1, scale: 1, y: 0 }
              : { opacity: 0, scale: 0.9, y: 20 }
          }
          transition={isCard ? CARD_ENTER_SPRING : CARD_EXIT_EASE}
          style={{
            transformOrigin: "50% 100%",
            visibility: ctrl.cardVisible ? "visible" : "hidden",
          }}
          onMouseEnter={ctrl.handleSurfaceEnter}
          onMouseMove={ctrl.handleSurfaceMove}
          onMouseLeave={ctrl.handleSurfaceLeave}
          className={cn(
            "absolute bottom-0 left-0 z-20 will-change-transform",
            isCard ? "pointer-events-auto" : "pointer-events-none",
          )}
        >
          <OverlayCard ctrl={ctrl} />
        </motion.div>
      )}
    </div>
  );

  if (ctrl.isDesktop) {
    return (
      <div className="pointer-events-none flex h-screen w-screen items-end justify-center overflow-hidden px-[12px] pb-[14px]">
        {overlayStageView}
      </div>
    );
  }

  return (
    <div className="paper-canvas flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      <div className="brutal-card-sm flex flex-wrap items-center gap-2 rounded-full bg-white px-4 py-2 font-mono text-[10.5px] font-black uppercase">
        <span className="rounded-full bg-[var(--ink)] px-2.5 py-0.5 text-white">OVERLAY PREVIEW</span>
        <span className="text-[var(--ink-soft)]">ORB → PILL → CARD</span>
        {(["orb", "pill", "card"] as const).map((s) => (
          <Button
            key={s}
            variant={ctrl.stage === s ? "primary" : "secondary"}
            size="sm"
            className="h-6 rounded-full px-2.5 text-[9.5px]"
            onClick={() => ctrl.transitionToStage(s)}
          >
            {s}
          </Button>
        ))}
      </div>
      {overlayStageView}
    </div>
  );
}
