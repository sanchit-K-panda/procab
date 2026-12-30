import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  ClipboardPaste,
  Copy,
  GripVertical,
  Minimize2,
  Minus,
  Radio,
  Sparkles,
  Square,
  Undo2,
  Wand2,
} from "lucide-react";
import {
  AiConfigSchema,
  analyzePrompt,
  SEED_VOCAB,
  VocabIndex,
  type AiConfig,
  type PromptDiagnostic,
  type SuggestionOption,
  type VocabEntry,
} from "@procab/engine";
import { applyDiagnosticEdit, PromptEditor } from "@/components/PromptEditor";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { Button } from "@/components/ui/button";
import { isElectronEnv, procabBackend, type OverlayConfig, type OverlayStage } from "@/lib/storage";
import { formatOverlayError, shouldApplyIncomingStage } from "@/lib/overlayHelpers";
import { getSpellChecker, scheduleSpellLoad, useSpellVersion } from "@/lib/spell";
import { cn } from "@/lib/utils";

const FALLBACK_SAMPLE =
  "ok so we are going to make it overlay on all the apps like antigravity, claude on web or app or chatgpt " +
  "and we are going to recommend or suggest the readable with guard clauses, pure helpers, and strict types version there itself";

/** Island (visible surface) size per stage; the transparent window around it never resizes between orb and pill. */
const ISLAND: Readonly<Record<OverlayStage, { w: number; h: number; r: number }>> = {
  orb: { w: 62, h: 62, r: 31 },
  pill: { w: 274, h: 54, r: 27 },
  card: { w: 606, h: 518, r: 26 },
};
const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const;
const ISLAND_SPRING = { type: "spring", stiffness: 420, damping: 40, mass: 0.8 } as const;
const TAP_SPRING = { type: "spring", stiffness: 600, damping: 30 } as const;
const LAYER_FADE = { duration: 0.12, ease: SMOOTH_EASE } as const;
/** Matches the island spring settle time; the native window only shrinks after the visual has finished. */
const COLLAPSE_SETTLE_MS = 340;
const CARD_HIDE_DELAY_MS = 140;
const CARD_PREMOUNT_MS = 900;
const CARD_INNER = { w: 600, h: 512 } as const;

function dismissKey(d: PromptDiagnostic): string {
  return `${d.ruleId}::${d.original.toLowerCase()}`;
}

export function OverlayWidget() {
  const isDesktop = isElectronEnv();
  const [entries, setEntries] = useState<VocabEntry[]>([...SEED_VOCAB]);
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => AiConfigSchema.parse({}));
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig>({
    enabled: true,
    clipboardWatch: true,
    liveFocusWatch: true,
    promptOnly: true,
  });
  const [stage, setStage] = useState<OverlayStage>(() => {
    if (isDesktop) return "orb";
    const qs = new URLSearchParams(window.location.search).get("stage");
    return qs === "orb" || qs === "pill" || qs === "card" ? qs : "card";
  });
  const [surfaceLabel, setSurfaceLabel] = useState<string>(isDesktop ? "" : "ANTIGRAVITY");
  const [hasLiveTarget, setHasLiveTarget] = useState(false);
  const [prompt, setPrompt] = useState(isDesktop ? "" : FALLBACK_SAMPLE);
  const [analyzedPrompt, setAnalyzedPrompt] = useState(isDesktop ? "" : FALLBACK_SAMPLE);
  const [focusNonce, setFocusNonce] = useState(0);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [activeDiagId, setActiveDiagId] = useState<string | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);
  const [typingActive, setTypingActive] = useState(false);
  const [cardMounted, setCardMounted] = useState(!isDesktop);
  const [cardVisible, setCardVisible] = useState(!isDesktop);
  const spellVersion = useSpellVersion();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const shrinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageRef = useRef<OverlayStage>(stage);
  const transitionSeqRef = useRef(0);
  const hoveringIslandRef = useRef(false);
  stageRef.current = stage;

  const index = useMemo(() => new VocabIndex(entries), [entries]);

  // Keep keystrokes 0.0 ms instant inside CodeMirror; debounce heavy analysis + Hunspell by 75 ms while typing.
  useEffect(() => {
    if (!prompt || Math.abs(prompt.length - analyzedPrompt.length) > 3) {
      setAnalyzedPrompt(prompt);
      return;
    }
    const t = setTimeout(() => setAnalyzedPrompt(prompt), 75);
    return () => clearTimeout(t);
  }, [prompt, analyzedPrompt.length]);

  const report = useMemo(
    () =>
      analyzePrompt(analyzedPrompt, index, {
        showStrengths: true,
        spell: getSpellChecker() ?? undefined,
        // The word still being typed is not a typo; once typing pauses it is checked too.
        spellIncludeTrailing: !typingActive,
      }),
    // spellVersion changes when the dictionary finishes loading in the background.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analyzedPrompt, index, typingActive, spellVersion],
  );
  const visibleDiags = useMemo(
    () => report.diagnostics.filter((d) => !dismissed.has(dismissKey(d))),
    [report.diagnostics, dismissed],
  );
  const redCount = useMemo(
    () => visibleDiags.filter((d) => d.category === "filler").length,
    [visibleDiags],
  );
  const yellowCount = useMemo(
    () =>
      visibleDiags.filter(
        (d) =>
          d.category === "vocab" ||
          d.category === "ambiguous" ||
          d.category === "structure" ||
          d.category === "spelling",
      ).length,
    [visibleDiags],
  );
  const greenCount = useMemo(
    () => visibleDiags.filter((d) => d.category === "strength").length,
    [visibleDiags],
  );
  const fixCount = redCount + yellowCount;

  const topFixes = useMemo(
    () =>
      visibleDiags
        .filter(
          (d) =>
            d.category !== "strength" &&
            d.suggestions.some((s) => s.kind !== "hint" || Boolean(s.action)),
        )
        .slice(0, 3),
    [visibleDiags],
  );

  const triggerActivity = () => {
    setTypingActive(true);
    setPulseSeq((n) => n + 1);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setTypingActive(false);
      typingTimerRef.current = null;
    }, 950);
  };

  const transitionToStage = (next: OverlayStage) => {
    if (next === stageRef.current && !shrinkTimerRef.current) return;
    if (shrinkTimerRef.current) {
      clearTimeout(shrinkTimerRef.current);
      shrinkTimerRef.current = null;
    }
    transitionSeqRef.current += 1;
    const seq = transitionSeqRef.current;
    const from = stageRef.current;

    if (!isDesktop) {
      setStage(next);
      return;
    }
    // Growing into the card: enlarge the transparent window first (invisible, anchored bottom-center),
    // then start the morph two frames later so the first animated frames are never clipped.
    if (next === "card" && from !== "card") {
      void procabBackend.setOverlayStage(next).then(() => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (seq === transitionSeqRef.current) setStage(next);
          }),
        );
      });
      return;
    }
    setStage(next);
    // Leaving the card: let the morph finish, then shrink the native window.
    if (from === "card") {
      shrinkTimerRef.current = setTimeout(() => {
        shrinkTimerRef.current = null;
        void procabBackend.setOverlayStage(next);
      }, COLLAPSE_SETTLE_MS);
      return;
    }
    // orb <-> pill share one window size: no native resize at all.
    void procabBackend.setOverlayStage(next);
  };

  useEffect(() => {
    void Promise.all([
      procabBackend.listEntries(),
      procabBackend.getAiConfig(),
      procabBackend.getOverlayConfig(),
      isDesktop ? procabBackend.readClipboard() : Promise.resolve(""),
    ]).then(([loadedEntries, loadedAi, loadedOverlay, clip]) => {
      setEntries(loadedEntries);
      setAiConfig(loadedAi);
      setOverlayConfig(loadedOverlay);
      if (isDesktop && clip.trim() && clip.length <= 20_000) {
        setPrompt(clip);
      }
    });

    if (!window.procabApi) return;
    const unsubClip = window.procabApi.onClipboardPrompt((text) => {
      if (!text.trim()) return;
      setPrompt(text);
      setDismissed(new Set());
      setAiPreview(null);
      setHasLiveTarget(false);
      setSurfaceLabel("CLIPBOARD");
      setAiNote("CLIPBOARD UPDATED");
      triggerActivity();
    });
    const unsubFocus = window.procabApi.onFocusPrompt((ev) => {
      // Never overwrite user edits while the Quick-Fix Card is open.
      if (stageRef.current === "card") return;
      if (ev.surfaceLabel) setSurfaceLabel(ev.surfaceLabel);
      setHasLiveTarget(ev.hwnd > 0);
      setDismissed(new Set());
      setAiPreview(null);
      if (!ev.text.trim()) {
        setPrompt("");
        setAnalyzedPrompt("");
        return;
      }
      setPrompt(ev.text);
      setAnalyzedPrompt(ev.text);
      triggerActivity();
    });
    const unsubState = window.procabApi.onOverlayState((state) => {
      setOverlayConfig(state.config);
      const incoming = state.stage ?? (state.expanded ? "card" : "orb");
      if (shouldApplyIncomingStage(stageRef.current, incoming, Boolean(shrinkTimerRef.current))) {
        setStage(incoming);
      }
    });
    return () => {
      if (shrinkTimerRef.current) clearTimeout(shrinkTimerRef.current);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      unsubClip();
      unsubFocus();
      unsubState();
    };
  }, [isDesktop]);

  useEffect(() => {
    const stopSpellLoad = scheduleSpellLoad(entries, isDesktop ? 1200 : 150);
    if (!isDesktop) return stopSpellLoad;
    // Pre-mount the CodeMirror card while idle so expanding never pays editor start-up cost mid-animation.
    const premount = setTimeout(() => setCardMounted(true), CARD_PREMOUNT_MS);
    return () => {
      stopSpellLoad();
      clearTimeout(premount);
    };
  }, [isDesktop, entries]);

  useEffect(() => {
    if (!isDesktop) return;
    if (stage === "card") {
      setCardMounted(true);
      setCardVisible(true);
      procabBackend.setOverlayClickThrough(false);
      const focusTimer = setTimeout(() => setFocusNonce((n) => n + 1), 60);
      return () => clearTimeout(focusTimer);
    }
    procabBackend.setOverlayClickThrough(!hoveringIslandRef.current);
    const t = setTimeout(() => setCardVisible(false), CARD_HIDE_DELAY_MS);
    return () => clearTimeout(t);
  }, [isDesktop, stage]);

  const transitionRef = useRef(transitionToStage);
  transitionRef.current = transitionToStage;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stageRef.current !== "orb") {
        transitionRef.current("orb");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!aiBusy) {
      setAiElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      setAiElapsed(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [aiBusy]);

  useEffect(() => {
    if (!aiNote) return;
    const t = setTimeout(() => setAiNote(null), 2600);
    return () => clearTimeout(t);
  }, [aiNote]);

  const commitPrompt = (next: string, pushUndo = true) => {
    if (pushUndo && next !== prompt) {
      setUndoStack((prev) => [...prev.slice(-24), prompt]);
    }
    setPrompt(next);
    if (pushUndo) {
      setAnalyzedPrompt(next);
    } else {
      triggerActivity();
    }
    setAiPreview(null);
  };

  const handleApplySuggestion = (diag: PromptDiagnostic, sug: SuggestionOption) => {
    const next = applyDiagnosticEdit(prompt, diag, sug);
    if (next === null) {
      setAiNote("EDIT MANUALLY");
      return;
    }
    commitPrompt(next, true);
    setActiveDiagId(null);
    if (sug.action === "structure_md") setAiNote("STRUCTURED (MD)");
    else if (sug.action === "structure_xml") setAiNote("STRUCTURED (XML)");
    else setAiNote(sug.kind === "delete" ? "REMOVED" : `→ ${sug.label}`);
  };

  const handleDismiss = (diag: PromptDiagnostic) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(dismissKey(diag));
      return next;
    });
    if (activeDiagId === diag.id) setActiveDiagId(null);
  };

  const handlePasteBack = async (overrideText?: string) => {
    const textToSend = overrideText ?? prompt;
    if (!textToSend.trim()) return;
    if (overrideText !== undefined) {
      commitPrompt(overrideText, true);
    }
    if (isDesktop) {
      setStage("orb");
    }
    const ok = hasLiveTarget
      ? await procabBackend.replaceInBox(textToSend)
      : await procabBackend.pasteBackOverlay(textToSend);
    if (!ok) {
      setAiNote("COPIED — PRESS CTRL+V");
    }
  };

  const handleCopyOnly = async () => {
    if (!prompt.trim()) return;
    await procabBackend.copyAndHideOverlay(prompt);
    setAiNote("COPIED! CTRL+V");
    if (isDesktop) setStage("orb");
  };

  const handleCancelAi = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    void procabBackend.cancelAiRewrite();
    setAiBusy(false);
    setAiNote("AI CANCELLED");
  };

  const handleAiRewrite = async () => {
    if (aiBusy) {
      handleCancelAi();
      return;
    }
    if (!prompt.trim()) return;
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiBusy(true);
    setAiNote("LOCAL AI…");
    try {
      const res = await procabBackend.aiRewrite(prompt, "surgical", report, aiConfig, controller.signal);
      if (controller.signal.aborted) return;
      setAiPreview(res.rewritten);
      setAiNote(`READY · ${Math.round(res.elapsedMs / 100) / 10}S`);
    } catch (err) {
      if (controller.signal.aborted) return;
      setAiNote(formatOverlayError(err));
    } finally {
      if (aiAbortRef.current === controller) aiAbortRef.current = null;
      setAiBusy(false);
    }
  };

  const handleToggleWatch = async () => {
    const next: OverlayConfig = { ...overlayConfig, liveFocusWatch: !overlayConfig.liveFocusWatch };
    const saved = await procabBackend.setOverlayConfig(next);
    setOverlayConfig(saved);
    setAiNote(saved.liveFocusWatch ? "LIVE WATCH ON" : "LIVE WATCH PAUSED");
  };

  const hasText = Boolean(prompt.trim());
  const scoreStrong = hasText && report.scores.overall >= 72;
  const badgeColor = !hasText ? "#5A564F" : fixCount > 0 ? (redCount > 0 ? "#E61E14" : "#FFD600") : "#16A34A";
  const badgeFg = badgeColor === "#FFD600" ? "#0D0D0D" : "#FFFFFF";

  const dims = ISLAND[stage];

  const handleIslandEnter = () => {
    hoveringIslandRef.current = true;
    if (isDesktop) procabBackend.setOverlayClickThrough(false);
  };

  const handleIslandLeave = () => {
    hoveringIslandRef.current = false;
    if (isDesktop && stageRef.current !== "card") {
      procabBackend.setOverlayClickThrough(true);
    }
  };

  // Single continuous morphing island: orb <-> pill <-> card animate one element's geometry with zero remount hitch.
  const morphingIsland = (
    <motion.div
      initial={false}
      animate={{ width: dims.w, height: dims.h }}
      transition={ISLAND_SPRING}
      onMouseEnter={handleIslandEnter}
      onMouseLeave={handleIslandLeave}
      className="relative shrink-0 overflow-visible will-change-transform"
    >
      {/* Subtle expanding concentric ink ring around the orb when live text updates arrive */}
      <AnimatePresence>
        {stage === "orb" && typingActive && (
          <motion.span
            key={pulseSeq}
            initial={{ scale: 0.96, opacity: 0.55 }}
            animate={{ scale: 1.34, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.72, ease: SMOOTH_EASE }}
            className="pointer-events-none absolute -inset-[3px] rounded-full border-2 will-change-transform"
            style={{ borderColor: badgeColor }}
          />
        )}
      </AnimatePresence>

      {/* Floating orb fix-count stamp (sits outside the clipped inner surface so it never gets cropped) */}
      <AnimatePresence>
        {stage === "orb" && hasText && (
          <motion.span
            key={`orb-badge-${fixCount}`}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={LAYER_FADE}
            className="pointer-events-none absolute -top-1 -right-1 z-20 grid h-[21px] min-w-[21px] place-items-center rounded-full border-2 border-[var(--ink)] px-1 font-mono text-[9.5px] font-black leading-none"
            style={{ background: badgeColor, color: badgeFg }}
          >
            {fixCount > 0 ? fixCount : "✓"}
          </motion.span>
        )}
      </AnimatePresence>

      {/* Morphing brutalist crayon surface */}
      <motion.div
        initial={false}
        animate={{
          borderRadius: dims.r,
          backgroundColor: stage === "card" ? "#F4F1EA" : "#FFFFFF",
          boxShadow: stage === "card" ? "5px 6px 0 #0D0D0D" : "3px 4px 0 #0D0D0D",
        }}
        transition={ISLAND_SPRING}
        className="relative h-full w-full overflow-hidden border-[2.5px] border-[var(--ink)] text-[var(--ink)]"
      >
        {/* Layer 1: Compact floating orb — ONLY register -webkit-app-region: drag when stage === "orb"!
            (Chromium's Win32 WM_NCHITTEST ignores pointer-events:none/opacity:0 and would otherwise lock out card clicks.) */}
        <motion.div
          initial={false}
          animate={{ opacity: stage === "orb" ? 1 : 0, scale: stage === "orb" ? 1 : 0.72 }}
          transition={LAYER_FADE}
          style={{ visibility: stage === "orb" ? "visible" : "hidden" }}
          className={cn(
            "absolute inset-0 grid place-items-center",
            stage === "orb"
              ? "app-drag-region pointer-events-auto z-10 cursor-grab active:cursor-grabbing"
              : "pointer-events-none z-0",
          )}
          title="Drag rim to move · Click cursor to open status pill"
        >
          <motion.button
            type="button"
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.9 }}
            transition={TAP_SPRING}
            onClick={() => transitionToStage("pill")}
            className="app-no-drag grid h-[48px] w-[48px] cursor-pointer place-items-center rounded-full transition-colors hover:bg-[var(--paper)]"
            aria-label="Open Procab status pill"
          >
            <CrayonCursorMark size={38} />
          </motion.button>
        </motion.div>

        {/* Layer 2: Compact rounded status pill — disable drag region when hidden so it never intercepts card clicks */}
        <motion.div
          initial={false}
          animate={{ opacity: stage === "pill" ? 1 : 0, scale: stage === "pill" ? 1 : 0.92 }}
          transition={LAYER_FADE}
          style={{ visibility: stage === "pill" ? "visible" : "hidden" }}
          className={cn(
            "absolute inset-0 flex select-none items-center gap-1.5 px-2",
            stage === "pill" ? "pointer-events-auto z-10" : "pointer-events-none z-0",
          )}
        >
          <div
            className={cn(
              "flex h-8 w-5 shrink-0 cursor-grab items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--paper-dim)] active:cursor-grabbing",
              stage === "pill" && "app-drag-region",
            )}
            title="Drag pill anywhere"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={TAP_SPRING}
            onClick={() => transitionToStage("card")}
            className="app-no-drag flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
            title="Click to open full quick-fix editor"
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
                    style={{ background: badgeColor }}
                  />
                )}
              </span>
              <span className="mt-0.5 flex items-center gap-1 font-mono text-[8.5px] font-black uppercase text-[var(--ink-soft)]">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--red)]" />
                {redCount}
                <span className="inline-block h-1.5 w-1.5 rounded-full border border-[var(--ink)]/40 bg-[#FFD600]" />
                {yellowCount}
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                {greenCount}
              </span>
            </div>

            <span
              className="rounded-full border-2 border-[var(--ink)] px-1.5 py-0.5 font-mono text-[11px] font-black tabular-nums leading-none text-white"
              style={{ background: !hasText ? "#5A564F" : scoreStrong ? "#16A34A" : "#E61E14" }}
            >
              {hasText ? report.scores.overall : "--"}
            </span>
            <span
              className={cn(
                "rounded-full border-2 border-[var(--ink)] px-1.5 py-0.5 font-mono text-[8.5px] font-black uppercase leading-none",
                fixCount > 0 ? "bg-[#FFD600] text-[#0D0D0D]" : "bg-[#16A34A] text-white",
              )}
            >
              {fixCount > 0 ? `${fixCount}!` : "OK"}
            </span>
          </motion.button>

          <button
            type="button"
            onClick={() => void procabBackend.openStudio(prompt)}
            className="app-no-drag grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border border-transparent text-[var(--ink-muted)] hover:border-[var(--ink)] hover:bg-[var(--paper-dim)] hover:text-[var(--ink)]"
            aria-label="Open full Procab Studio"
            title="Open Procab Studio"
          >
            <ArrowUpRight className="h-3.5 w-3.5 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={() => transitionToStage("orb")}
            className="app-no-drag grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border border-transparent text-[var(--ink-muted)] hover:border-[var(--ink)] hover:bg-[var(--paper-dim)] hover:text-[var(--ink)]"
            aria-label="Collapse to cursor orb"
            title="Shrink to orb"
          >
            <Minus className="h-3 w-3 stroke-[3]" />
          </button>
        </motion.div>

        {/* Layer 3: Pre-mounted full quick-fix editor card (fixed inner box avoids text reflow mid-morph) */}
        {cardMounted && (
          <motion.div
            initial={false}
            animate={{ opacity: stage === "card" ? 1 : 0 }}
            transition={LAYER_FADE}
            style={{
              width: CARD_INNER.w,
              height: CARD_INNER.h,
              visibility: cardVisible ? "visible" : "hidden",
            }}
            className={cn(
              "absolute top-0 left-0 flex flex-col overflow-hidden bg-[var(--paper)]",
              stage === "card" ? "pointer-events-auto z-10" : "pointer-events-none z-0",
            )}
          >
            {/* Top Drag Header */}
            <div
              className={cn(
                "flex shrink-0 items-center justify-between gap-2 border-b-[2.5px] border-[var(--ink)] bg-white px-4 py-2.5",
                stage === "card" && "app-drag-region",
              )}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <CrayonCursorMark size={26} className="shrink-0" />
                <span className="font-display max-w-[115px] truncate text-[12.5px] font-black uppercase tracking-tight text-[var(--ink)]">
                  {surfaceLabel || "PROCAB"}
                </span>
                <span
                  className="rounded-full border-2 border-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-black tabular-nums text-white"
                  style={{ background: !hasText ? "#5A564F" : scoreStrong ? "#16A34A" : "#E61E14" }}
                >
                  {hasText ? report.scores.overall : "--"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[var(--red)] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
                  {redCount} REM
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[#FFD600] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[#0D0D0D]">
                  {yellowCount} CHG
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[#16A34A] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
                  {greenCount} GOOD
                </span>
              </div>

              <div className="app-no-drag flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleToggleWatch()}
                  className={cn(
                    "inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border-2 border-[var(--ink)] px-2 font-mono text-[9px] font-black uppercase transition",
                    overlayConfig.liveFocusWatch ? "bg-[var(--ink)] text-white" : "bg-[var(--paper-dim)] text-[var(--ink)]",
                  )}
                  title="Toggle live text-box watch across Antigravity, Claude, ChatGPT, and browsers"
                >
                  <Radio className="h-3 w-3" />
                  {overlayConfig.liveFocusWatch ? "LIVE" : "OFF"}
                </button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-6 rounded-full px-2.5 text-[9px]"
                  onClick={() => void procabBackend.openStudio(prompt)}
                  title="Open full Procab Studio"
                >
                  Studio
                  <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 rounded-full"
                  onClick={() => transitionToStage("orb")}
                  aria-label="Collapse to cursor orb"
                  title="Collapse to orb (Esc)"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Status notice bar */}
            <AnimatePresence>
              {aiNote && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex shrink-0 items-center justify-between overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--ink)] px-4 py-1 font-mono text-[9.5px] font-black uppercase tracking-wider text-white"
                >
                  <span>{aiNote}</span>
                  {aiBusy && (
                    <button
                      type="button"
                      onClick={handleCancelAi}
                      className="cursor-pointer rounded-full border border-white px-2 py-0.5 text-[9px] hover:bg-[var(--red)]"
                    >
                      CANCEL ({aiElapsed}S)
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Inline CodeMirror Prompt Editor */}
            <div className="app-no-drag m-3 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border-[2.5px] border-[var(--ink)] bg-white shadow-[3px_3px_0px_#0D0D0D]">
              <PromptEditor
                value={prompt}
                diagnostics={visibleDiags}
                activeId={activeDiagId}
                autoFocusToken={focusNonce}
                onChange={(next) => commitPrompt(next, false)}
                onSelectDiag={setActiveDiagId}
                onApplySuggestion={handleApplySuggestion}
                onDismiss={handleDismiss}
              />
            </div>

            {/* AI Rewrite Inline Preview */}
            {aiPreview && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="app-no-drag mx-3 mb-2 rounded-2xl border-2 border-[var(--ink)] bg-white p-2.5 shadow-[3px_3px_0px_#16A34A]"
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className="rounded-full bg-[#16A34A] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
                    AI Rewrite Ready
                  </span>
                  <div className="flex gap-1">
                    {isDesktop && (
                      <Button
                        variant="primary"
                        size="sm"
                        className="h-5 rounded-full px-2.5 text-[9.5px]"
                        onClick={() => void handlePasteBack(aiPreview)}
                        title="Apply rewrite and paste directly into the active text box"
                      >
                        {hasLiveTarget ? "Apply & Replace" : "Apply & Paste"}
                      </Button>
                    )}
                    <Button
                      variant="ink"
                      size="sm"
                      className="h-5 rounded-full px-2.5 text-[9.5px]"
                      onClick={() => commitPrompt(aiPreview, true)}
                    >
                      Apply
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-5 rounded-full px-2 text-[9.5px]"
                      onClick={() => setAiPreview(null)}
                    >
                      Drop
                    </Button>
                  </div>
                </div>
                <p className="max-h-28 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] font-semibold leading-relaxed text-[var(--ink)]">
                  {aiPreview}
                </p>
              </motion.div>
            )}

            {/* Up to 3 Guaranteed-Working Fix Rows */}
            {!aiPreview && topFixes.length > 0 && (
              <div className="app-no-drag mx-3 mb-2 flex flex-col gap-1.5">
                {topFixes.map((d) => {
                  const firstSug = d.suggestions.find((s) => s.kind !== "hint" || Boolean(s.action))!;
                  const isRemove = d.category === "filler";
                  const isSpell = d.category === "spelling";
                  return (
                    <motion.div
                      key={d.id}
                      layout
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--ink)] bg-white px-2.5 py-1 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "shrink-0 rounded-full border border-[var(--ink)] px-1.5 font-mono text-[8.5px] font-black uppercase",
                            isRemove ? "bg-[var(--red)] text-white" : "bg-[#FFD600] text-[#0D0D0D]",
                          )}
                        >
                          {isRemove ? "REMOVE" : isSpell ? "SPELL" : "CHANGE"}
                        </span>
                        <span
                          className={cn(
                            "truncate font-mono font-bold",
                            isRemove ? "text-[var(--red)] line-through" : "text-[var(--ink)]",
                          )}
                        >
                          {d.original}
                        </span>
                        <span className="shrink-0 font-black text-[var(--ink)]">→</span>
                        <span className="truncate font-bold text-[var(--ink)]">{firstSug.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplySuggestion(d, firstSug)}
                        className={cn(
                          "h-5 shrink-0 cursor-pointer rounded-full border-2 border-[var(--ink)] px-2.5 font-mono text-[9px] font-black uppercase shadow-[1.5px_1.5px_0px_#0D0D0D] transition hover:bg-[var(--ink)] hover:text-white",
                          isRemove ? "bg-[var(--red)] text-white" : "bg-[#FFD600] text-[#0D0D0D]",
                        )}
                      >
                        {isRemove ? "CUT" : "FIX"}
                      </button>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Bottom Action Bar */}
            <div className="app-no-drag flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-t-[2.5px] border-[var(--ink)] bg-white px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant={aiBusy ? "danger" : "ai"}
                  size="sm"
                  className="rounded-full"
                  disabled={!hasText && !aiBusy}
                  onClick={() => void handleAiRewrite()}
                  title={aiBusy ? "Click to cancel slow Ollama rewrite" : "Run local Ollama rewrite"}
                >
                  {aiBusy ? <Square className="h-2.5 w-2.5 fill-current" /> : <Sparkles className="h-3 w-3" />}
                  {aiBusy ? `Stop ${aiElapsed}s` : "AI"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    const fresh =
                      analyzedPrompt === prompt
                        ? report
                        : analyzePrompt(prompt, index, {
                            showStrengths: true,
                            spell: getSpellChecker() ?? undefined,
                            spellIncludeTrailing: true,
                          });
                    if (fresh.safeFixedPrompt !== prompt) {
                      commitPrompt(fresh.safeFixedPrompt, true);
                      setAiNote("CUT RED FILLER");
                    } else {
                      setAiNote("NO RED FILLER");
                    }
                  }}
                >
                  Cut Red
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    const fresh =
                      analyzedPrompt === prompt
                        ? report
                        : analyzePrompt(prompt, index, {
                            showStrengths: true,
                            spell: getSpellChecker() ?? undefined,
                            spellIncludeTrailing: true,
                          });
                    if (fresh.rewrittenPrompt !== prompt) {
                      commitPrompt(fresh.rewrittenPrompt, true);
                      setAiNote("AUTO-FIXED (0 MS)");
                    } else {
                      setAiNote("ALREADY CLEAN");
                    }
                  }}
                >
                  <Wand2 className="h-3 w-3" />
                  Auto-fix
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  disabled={undoStack.length === 0}
                  onClick={() => {
                    const prev = undoStack[undoStack.length - 1];
                    if (prev === undefined) return;
                    setUndoStack((s) => s.slice(0, -1));
                    setPrompt(prev);
                  }}
                  aria-label="Undo"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="flex items-center gap-1.5">
                {isDesktop && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="rounded-full"
                    onClick={() => void handleCopyOnly()}
                    title="Copy to clipboard and hide"
                    aria-label="Copy and hide"
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  className="rounded-full"
                  onClick={() => void (isDesktop ? handlePasteBack() : handleCopyOnly())}
                  title={
                    isDesktop
                      ? hasLiveTarget
                        ? `Replace the text directly inside ${surfaceLabel} (restores your clipboard)`
                        : "Copy, return to active app, and paste (Ctrl+V)"
                      : "Copy prompt"
                  }
                >
                  {isDesktop ? <ClipboardPaste className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {isDesktop ? (hasLiveTarget ? "Replace In Box" : "Paste Back") : "Copy"}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </motion.div>
    </motion.div>
  );

  if (isDesktop) {
    return (
      <div className="flex h-screen w-screen items-end justify-center overflow-hidden px-[12px] pb-[14px]">
        {morphingIsland}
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
            variant={stage === s ? "primary" : "secondary"}
            size="sm"
            className="h-6 rounded-full px-2.5 text-[9.5px]"
            onClick={() => transitionToStage(s)}
          >
            {s}
          </Button>
        ))}
      </div>
      {morphingIsland}
    </div>
  );
}
