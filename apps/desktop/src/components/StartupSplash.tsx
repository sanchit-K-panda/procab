import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CrayonCursorMark } from "@/components/CrayonMark";

export interface StartupSplashProps {
  onComplete: () => void;
}

type SplashPhase = "approach" | "press" | "stamped" | "exit";

const APPROACH_MS = 300;
const PRESS_MS = 450;
const STAMPED_MS = 1040;
const EXIT_MS = 1280;
const REDUCED_EXIT_MS = 220;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const PRESS_SPRING = { type: "spring", stiffness: 620, damping: 28, mass: 0.65 } as const;

const CLICK_SPARKS = [
  { id: "tl", x: -44, y: -36, rotate: -38, color: "#E61E14" },
  { id: "tr", x: 38, y: -42, rotate: 42, color: "#0D0D0D" },
  { id: "bl", x: -48, y: 28, rotate: -135, color: "#0D0D0D" },
  { id: "br", x: 42, y: 24, rotate: 145, color: "#E61E14" },
] as const;

/**
 * Simple clicky startup animation: the user's crayon cursor logo glides onto a
 * tactile paper button, clicks down with an ink ripple + comic sparks, stamps
 * the Procab wordmark, and pops straight into the Studio app.
 */
export function StartupSplash({ onComplete }: StartupSplashProps) {
  const prefersReduced = useReducedMotion();
  const [phase, setPhase] = useState<SplashPhase>(prefersReduced ? "stamped" : "approach");
  const doneRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finishNow = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCompleteRef.current();
  };

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (prefersReduced) {
      timers.push(setTimeout(() => setPhase("exit"), 100));
      timers.push(setTimeout(finishNow, REDUCED_EXIT_MS));
    } else {
      timers.push(setTimeout(() => setPhase("press"), APPROACH_MS));
      timers.push(setTimeout(() => setPhase("stamped"), PRESS_MS));
      timers.push(setTimeout(() => setPhase("exit"), STAMPED_MS));
      timers.push(setTimeout(finishNow, EXIT_MS));
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        finishNow();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      for (const t of timers) clearTimeout(t);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [prefersReduced]);

  const isPressed = phase === "press";
  const isStamped = phase === "stamped" || phase === "exit";
  const isExiting = phase === "exit";

  return (
    <motion.div
      initial={false}
      animate={isExiting ? { opacity: 0, scale: prefersReduced ? 1 : 1.04 } : { opacity: 1, scale: 1 }}
      transition={{ duration: prefersReduced ? 0.14 : 0.24, ease: EASE_OUT }}
      onClick={finishNow}
      role="status"
      aria-label="Launching Procab Studio"
      className="paper-canvas fixed inset-0 z-[100] flex cursor-pointer select-none flex-col items-center justify-center overflow-hidden"
    >
      <div className="relative flex flex-col items-center gap-5">
        {/* Tactile click button + ink ripple + sparks */}
        <div className="relative grid h-[108px] w-[108px] place-items-center">
          {/* Concentric click ripple */}
          {(isPressed || isStamped) && !prefersReduced && (
            <motion.span
              initial={{ scale: 0.88, opacity: 0.85 }}
              animate={{ scale: 1.75, opacity: 0 }}
              transition={{ duration: 0.56, ease: EASE_OUT }}
              className="pointer-events-none absolute inset-0 rounded-[32px] border-[3px] border-[var(--red)] will-change-transform"
            />
          )}

          {/* Tiny comic click sparks around the button */}
          {(isPressed || isStamped) &&
            !prefersReduced &&
            CLICK_SPARKS.map((spark) => (
              <motion.span
                key={spark.id}
                initial={{ opacity: 0, x: spark.x * 0.65, y: spark.y * 0.65, scale: 0.6, rotate: spark.rotate }}
                animate={{ opacity: [0, 1, 0], x: spark.x * 1.25, y: spark.y * 1.25, scale: [0.6, 1.05, 0.5] }}
                transition={{ duration: 0.44, ease: EASE_OUT }}
                className="pointer-events-none absolute h-[3.5px] w-[13px] rounded-full will-change-transform"
                style={{ backgroundColor: spark.color }}
              />
            ))}

          {/* White brutalist squircle badge that physically clicks down */}
          <motion.div
            initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0.82, opacity: 0 }}
            animate={
              isPressed
                ? { scale: 0.9, x: 3, y: 4, opacity: 1, boxShadow: "1px 1px 0px #0D0D0D" }
                : { scale: 1, x: 0, y: 0, opacity: 1, boxShadow: "5px 6px 0px #0D0D0D" }
            }
            transition={PRESS_SPRING}
            className="relative grid h-[104px] w-[104px] place-items-center rounded-[28px] border-[3px] border-[var(--ink)] bg-white will-change-transform"
          >
            {/* Subtle target ring shown briefly before the cursor locks in */}
            <motion.span
              initial={false}
              animate={{ opacity: isStamped ? 0 : 0.35, scale: isPressed ? 0.55 : 1 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-none h-8 w-8 rounded-full border-2 border-dashed border-[var(--ink)]"
            />
          </motion.div>

          {/* The user's exact hand-drawn crayon cursor logo gliding in and clicking */}
          <motion.div
            initial={
              prefersReduced
                ? { x: 0, y: 0, scale: 1, opacity: 1 }
                : { x: 58, y: 50, scale: 0.92, rotate: 6, opacity: 0 }
            }
            animate={
              phase === "approach"
                ? { x: 4, y: 6, scale: 1.03, rotate: -2, opacity: 1 }
                : phase === "press"
                  ? { x: 1, y: 4, scale: 0.82, rotate: -5, opacity: 1 }
                  : { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }
            }
            transition={
              phase === "approach"
                ? { duration: 0.28, ease: EASE_OUT }
                : PRESS_SPRING
            }
            className="pointer-events-none absolute grid place-items-center will-change-transform"
          >
            <CrayonCursorMark size={74} />
          </motion.div>
        </div>

        {/* Brand stamp + crisp zero-filter red crayon underline */}
        <motion.div
          initial={prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 10, scale: 0.92 }}
          animate={isStamped ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 10, scale: 0.92 }}
          transition={PRESS_SPRING}
          className="flex flex-col items-center gap-1"
        >
          <span className="font-display text-[32px] font-black leading-none tracking-tight text-[var(--ink)]">
            Procab
          </span>
          <svg
            viewBox="0 0 128 10"
            width="124"
            height="10"
            aria-hidden="true"
            className="overflow-visible"
          >
            <motion.path
              d="M3 6 Q 34 2, 64 6 T 125 4"
              fill="none"
              stroke="#E61E14"
              strokeWidth="4.5"
              strokeLinecap="round"
              initial={{ pathLength: prefersReduced ? 1 : 0 }}
              animate={{ pathLength: isStamped ? 1 : 0 }}
              transition={{ duration: 0.26, ease: EASE_OUT }}
            />
          </svg>
        </motion.div>
      </div>
    </motion.div>
  );
}
