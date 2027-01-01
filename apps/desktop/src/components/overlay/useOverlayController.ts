import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AiConfigSchema,
  analyzePrompt,
  looksLikeGibberish,
  SEED_TEMPLATES,
  SEED_VOCAB,
  VocabIndex,
  type AiConfig,
  type AnalysisReport,
  type PromptDiagnostic,
  type PromptTemplate,
  type RewriteMode,
  type SuggestionOption,
  type VocabEntry,
} from "@procab/engine";
import { applyDiagnosticEdit } from "@/components/PromptEditor";
import {
  DEFAULT_OVERLAY_HOTKEY,
  isElectronEnv,
  procabBackend,
  type OverlayConfig,
  type OverlayDockAlign,
  type OverlayStage,
} from "@/lib/storage";
import { formatOverlayError, shouldApplyIncomingStage } from "@/lib/overlayHelpers";
import { addCustomSpellWords, getSpellChecker, scheduleSpellLoad, useSpellVersion } from "@/lib/spell";
import type { OverlayController, OverlayMetrics } from "./types";

const FALLBACK_SAMPLE =
  "ok so we are going to make it overlay on all the apps like antigravity, claude on web or app or chatgpt " +
  "and we are going to recommend or suggest the readable with guard clauses, pure helpers, and strict types version there itself";

const CARD_HIDE_DELAY_MS = 190;
const CARD_PREMOUNT_MS = 650;

function dismissKey(d: PromptDiagnostic): string {
  return `${d.ruleId}::${d.original.toLowerCase()}`;
}

export function useOverlayController(): OverlayController {
  const isDesktop = isElectronEnv();
  const [entries, setEntries] = useState<VocabEntry[]>([...SEED_VOCAB]);
  const [templates, setTemplates] = useState<PromptTemplate[]>([...SEED_TEMPLATES]);
  const [customSpellWords, setCustomSpellWords] = useState<string[]>([]);
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => AiConfigSchema.parse({}));
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig>({
    enabled: true,
    clipboardWatch: true,
    liveFocusWatch: true,
    promptOnly: true,
    codingAgentsOnly: true,
    allowedAgents: [],
    autoLocalAi: true,
    launchAtLogin: false,
    hotkey: DEFAULT_OVERLAY_HOTKEY,
    ignoredApps: [],
  });
  const [stage, setStage] = useState<OverlayStage>(() => {
    if (isDesktop) return "orb";
    const qs = new URLSearchParams(window.location.search).get("stage");
    return qs === "orb" || qs === "pill" || qs === "card" ? qs : "card";
  });
  const [surfaceLabel, setSurfaceLabel] = useState<string>(isDesktop ? "" : "ANTIGRAVITY");
  const [hasLiveTarget, setHasLiveTarget] = useState(false);
  const [dockAlign, setDockAlign] = useState<OverlayDockAlign>("center");
  const [boxActive, setBoxActive] = useState(!isDesktop);
  const [prompt, setPrompt] = useState(isDesktop ? "" : FALLBACK_SAMPLE);
  const [analyzedPrompt, setAnalyzedPrompt] = useState(isDesktop ? "" : FALLBACK_SAMPLE);
  const [focusNonce, setFocusNonce] = useState(0);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [activeDiagId, setActiveDiagId] = useState<string | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);
  const [typingActive, setTypingActive] = useState(false);
  const [cardMounted, setCardMounted] = useState(!isDesktop);
  const [cardVisible, setCardVisible] = useState(!isDesktop && stage === "card");
  const spellVersion = useSpellVersion();
  const [aiMode, setAiMode] = useState<RewriteMode>("surgical");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStreaming, setAiStreaming] = useState(false);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<string | null>(null);

  const aiAbortRef = useRef<AbortController | null>(null);
  const autoAiAbortRef = useRef<AbortController | null>(null);
  const autoAiInFlightRef = useRef(false);
  const lastAutoAiTextRef = useRef("");
  const aiBusyRef = useRef(false);
  const reportRef = useRef<AnalysisReport | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageRef = useRef<OverlayStage>(stage);
  const hoveringSurfaceRef = useRef(false);
  const clickThroughRef = useRef(isDesktop && stage !== "card");
  stageRef.current = stage;
  aiBusyRef.current = aiBusy;

  const setClickThrough = useCallback(
    (ignore: boolean) => {
      if (!isDesktop) return;
      if (clickThroughRef.current === ignore) return;
      clickThroughRef.current = ignore;
      procabBackend.setOverlayClickThrough(ignore);
    },
    [isDesktop],
  );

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
        spellIncludeTrailing: !typingActive,
      }),
    // spellVersion updates once the offline Hunspell dictionary loads or custom words are added.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analyzedPrompt, index, typingActive, spellVersion],
  );
  reportRef.current = report;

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

  const triggerActivity = useCallback(() => {
    setTypingActive(true);
    setPulseSeq((n) => n + 1);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setTypingActive(false);
      typingTimerRef.current = null;
    }, 950);
  }, []);

  // Zero-delay transition: the native transparent HWND never resizes, so the GPU morph begins on the click frame.
  const transitionToStage = useCallback(
    (next: OverlayStage) => {
      const from = stageRef.current;
      if (next === from) return;
      stageRef.current = next;
      if (next === "card") {
        setCardMounted(true);
        setCardVisible(true);
        setClickThrough(false);
      } else if (from === "card") {
        hoveringSurfaceRef.current = false;
        clickThroughRef.current = true;
      }
      setStage(next);
      if (isDesktop) {
        void procabBackend.setOverlayStage(next);
      }
    },
    [isDesktop, setClickThrough],
  );

  useEffect(() => {
    void Promise.all([
      procabBackend.listEntries(),
      procabBackend.listTemplates(),
      procabBackend.listSpellWords(),
      procabBackend.getAiConfig(),
      procabBackend.getOverlayConfig(),
      isDesktop ? procabBackend.getLatestFocus() : Promise.resolve(null),
      isDesktop ? procabBackend.readClipboard() : Promise.resolve(""),
    ]).then(([loadedEntries, loadedTemplates, loadedSpellWords, loadedAi, loadedOverlay, latestFocus, clip]) => {
      setEntries(loadedEntries);
      setTemplates(loadedTemplates);
      setCustomSpellWords(loadedSpellWords);
      addCustomSpellWords(loadedSpellWords);
      setAiConfig(loadedAi);
      setOverlayConfig(loadedOverlay);
      if (!isDesktop) return;
      if (latestFocus) {
        if (latestFocus.surfaceLabel) setSurfaceLabel(latestFocus.surfaceLabel);
        setHasLiveTarget(latestFocus.hwnd > 0);
        if (latestFocus.hwnd > 0) setBoxActive(true);
        if (latestFocus.text.trim()) {
          setPrompt(latestFocus.text);
          setAnalyzedPrompt(latestFocus.text);
          return;
        }
      }
      if (clip.trim() && clip.length <= 20_000) {
        setPrompt(clip);
        setAnalyzedPrompt(clip);
      }
    });

    if (!window.procabApi) return;
    const unsubClip = window.procabApi.onClipboardPrompt((text) => {
      if (stageRef.current === "card" || !text.trim()) return;
      setPrompt(text);
      setAnalyzedPrompt(text);
      setDismissed(new Set());
      setAiPreview(null);
      setHasLiveTarget(false);
      setSurfaceLabel("CLIPBOARD");
      setAiNote("CLIPBOARD UPDATED");
      triggerActivity();
    });
    const unsubFocus = window.procabApi.onFocusPrompt((ev) => {
      if (stageRef.current === "card") return;
      if (ev.surfaceLabel) setSurfaceLabel(ev.surfaceLabel);
      setHasLiveTarget(ev.hwnd > 0);
      setBoxActive(true);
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
      void procabBackend.getAiConfig().then(setAiConfig).catch(() => undefined);
      if (state.align) setDockAlign(state.align);
      if (typeof state.boxActive === "boolean") setBoxActive(state.boxActive);
      const incoming = state.stage ?? (state.expanded ? "card" : "orb");
      if (shouldApplyIncomingStage(stageRef.current, incoming, false)) {
        stageRef.current = incoming;
        if (incoming === "card") {
          setCardMounted(true);
          setCardVisible(true);
          clickThroughRef.current = false;
        } else {
          hoveringSurfaceRef.current = false;
          clickThroughRef.current = true;
        }
        setStage(incoming);
      }
    });
    const unsubSpell = window.procabApi.onSpellWordsUpdated((words) => {
      setCustomSpellWords(words);
      addCustomSpellWords(words);
    });
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      unsubClip();
      unsubFocus();
      unsubState();
      unsubSpell();
    };
  }, [isDesktop, triggerActivity]);

  useEffect(() => {
    const stopSpellLoad = scheduleSpellLoad(entries, isDesktop ? 1200 : 150, customSpellWords);
    if (!isDesktop) return stopSpellLoad;
    // Pre-mount CodeMirror while idle so the very first pill -> card click has 0 ms mount overhead.
    const premount = setTimeout(() => setCardMounted(true), CARD_PREMOUNT_MS);
    return () => {
      stopSpellLoad();
      clearTimeout(premount);
    };
  }, [isDesktop, entries, customSpellWords]);

  useEffect(() => {
    if (stage === "card") {
      setCardMounted(true);
      setCardVisible(true);
      setClickThrough(false);
      const focusTimer = setTimeout(() => setFocusNonce((n) => n + 1), 45);
      return () => clearTimeout(focusTimer);
    }
    setClickThrough(!hoveringSurfaceRef.current);
    const hideTimer = setTimeout(() => setCardVisible(false), CARD_HIDE_DELAY_MS);
    return () => clearTimeout(hideTimer);
  }, [stage, setClickThrough]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (stageRef.current === "card") {
        transitionToStage("pill");
      } else if (stageRef.current === "pill") {
        transitionToStage("orb");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [transitionToStage]);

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
    if (!aiNote || aiBusy) return;
    const t = setTimeout(() => setAiNote(null), 2600);
    return () => clearTimeout(t);
  }, [aiNote, aiBusy]);

  const commitPrompt = useCallback(
    (next: string, pushUndo = true) => {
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
    },
    [prompt, triggerActivity],
  );

  const handleApplySuggestion = useCallback(
    (diag: PromptDiagnostic, sug: SuggestionOption) => {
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
    },
    [prompt, commitPrompt],
  );

  // 1-click fix directly from the inline pop-up chip above the active text box.
  const handleApplyInlineFix = useCallback(
    async (diag: PromptDiagnostic, sug: SuggestionOption) => {
      const next = applyDiagnosticEdit(prompt, diag, sug);
      if (next === null) return;
      commitPrompt(next, true);
      setActiveDiagId(null);
      if (isDesktop && hasLiveTarget) {
        const ok = await procabBackend.applyInlineFix(next);
        if (!ok) {
          setAiNote("COPIED. PRESS CTRL+V");
        }
      }
    },
    [prompt, commitPrompt, isDesktop, hasLiveTarget],
  );

  const handleDismiss = useCallback((diag: PromptDiagnostic) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(dismissKey(diag));
      return next;
    });
    setActiveDiagId((prev) => (prev === diag.id ? null : prev));
  }, []);

  const handleAddSpellWord = useCallback(async (word: string) => {
    const clean = word.trim();
    if (!clean) return;
    addCustomSpellWords([clean]);
    const updated = await procabBackend.addSpellWord(clean);
    setCustomSpellWords(updated);
    setAiNote(`ADDED "${clean.toUpperCase()}" TO DICTIONARY`);
  }, []);

  const handleInsertTemplate = useCallback(
    (tpl: PromptTemplate) => {
      commitPrompt(tpl.body, true);
      setAiNote(`LOADED: ${tpl.title.toUpperCase()}`);
    },
    [commitPrompt],
  );

  const handleIgnoreCurrentApp = useCallback(async () => {
    const target = surfaceLabel.trim();
    if (!target || target === "CLIPBOARD") return;
    const saved = await procabBackend.ignoreApp(target);
    setOverlayConfig(saved);
    setHasLiveTarget(false);
    setAiNote(`MUTED ${target.toUpperCase()}`);
  }, [surfaceLabel]);

  const handleCutRed = useCallback(() => {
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
  }, [analyzedPrompt, prompt, report, index, commitPrompt]);

  const handleAutoFix = useCallback(() => {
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
  }, [analyzedPrompt, prompt, report, index, commitPrompt]);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      if (prev !== undefined) {
        setPrompt(prev);
        setAnalyzedPrompt(prev);
        setAiPreview(null);
      }
      return stack.slice(0, -1);
    });
  }, []);

  const handlePasteBack = useCallback(
    async (overrideText?: string) => {
      const textToSend = overrideText ?? prompt;
      if (!textToSend.trim()) return;
      if (overrideText !== undefined) {
        commitPrompt(overrideText, true);
      }
      if (isDesktop) {
        stageRef.current = "orb";
        hoveringSurfaceRef.current = false;
        clickThroughRef.current = true;
        setStage("orb");
      }
      const ok = hasLiveTarget
        ? await procabBackend.replaceInBox(textToSend)
        : await procabBackend.pasteBackOverlay(textToSend);
      if (!ok) {
        setAiNote("COPIED. PRESS CTRL+V");
      }
    },
    [prompt, commitPrompt, isDesktop, hasLiveTarget],
  );

  const handleCopyOnly = useCallback(async () => {
    if (!prompt.trim()) return;
    await procabBackend.copyAndHideOverlay(prompt);
    setAiNote("COPIED! CTRL+V");
    if (isDesktop) {
      stageRef.current = "orb";
      hoveringSurfaceRef.current = false;
      clickThroughRef.current = true;
      setStage("orb");
    }
  }, [prompt, isDesktop]);

  // Pause-debounced Tier-2 local AI analyzer: strictly Ollama-only so cloud APIs never burn tokens.
  useEffect(() => {
    const trimmed = analyzedPrompt.trim();
    const canAutoRun =
      isDesktop &&
      aiConfig.provider === "ollama" &&
      overlayConfig.autoLocalAi &&
      boxActive &&
      trimmed.split(/\s+/).length >= 5 &&
      !looksLikeGibberish(trimmed, getSpellChecker() ?? undefined) &&
      trimmed !== lastAutoAiTextRef.current;

    if (!canAutoRun) {
      return;
    }

    const timer = setTimeout(() => {
      if (aiBusyRef.current || aiConfig.provider !== "ollama") return;
      autoAiAbortRef.current?.abort();
      const controller = new AbortController();
      autoAiAbortRef.current = controller;
      autoAiInFlightRef.current = true;
      lastAutoAiTextRef.current = trimmed;
      void procabBackend
        .aiRewrite(trimmed, aiMode, reportRef.current, aiConfig, controller.signal, undefined, undefined, { isAuto: true })
        .then((res) => {
          if (controller.signal.aborted || aiBusyRef.current) return;
          setAiPreview(res.rewritten);
          if (stageRef.current === "card") {
            setAiNote(`LOCAL AI READY · ${Math.round(res.elapsedMs / 100) / 10}S`);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            lastAutoAiTextRef.current = "";
          }
        })
        .finally(() => {
          if (autoAiAbortRef.current === controller) {
            autoAiAbortRef.current = null;
            autoAiInFlightRef.current = false;
          }
        });
    }, 1800);

    return () => {
      clearTimeout(timer);
      autoAiAbortRef.current?.abort();
      autoAiAbortRef.current = null;
      if (autoAiInFlightRef.current) {
        autoAiInFlightRef.current = false;
        void procabBackend.cancelAiRewrite();
      }
    };
  }, [analyzedPrompt, aiConfig, aiMode, boxActive, isDesktop, overlayConfig.autoLocalAi]);

  const handleCancelAi = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    autoAiAbortRef.current?.abort();
    autoAiAbortRef.current = null;
    autoAiInFlightRef.current = false;
    void procabBackend.cancelAiRewrite();
    setAiBusy(false);
    setAiStreaming(false);
    setAiNote("AI CANCELLED");
  }, []);

  const handleAiRewrite = useCallback(async () => {
    if (aiBusy) {
      handleCancelAi();
      return;
    }
    if (!prompt.trim()) return;
    autoAiAbortRef.current?.abort();
    autoAiAbortRef.current = null;
    autoAiInFlightRef.current = false;
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiBusy(true);
    setAiStreaming(true);
    setAiPreview("");
    setAiNote(`LOCAL AI (${aiMode.replace("_", " ").toUpperCase()})…`);
    try {
      const res = await procabBackend.aiRewrite(prompt, aiMode, report, aiConfig, controller.signal, (partial) => {
        if (!controller.signal.aborted && partial) {
          setAiPreview(partial);
        }
      });
      if (controller.signal.aborted) return;
      setAiPreview(res.rewritten);
      setAiNote(`READY · ${Math.round(res.elapsedMs / 100) / 10}S`);
    } catch (err) {
      if (controller.signal.aborted) return;
      setAiPreview(null);
      setAiNote(formatOverlayError(err));
    } finally {
      if (aiAbortRef.current === controller) aiAbortRef.current = null;
      setAiBusy(false);
      setAiStreaming(false);
    }
  }, [aiBusy, aiMode, handleCancelAi, prompt, report, aiConfig]);

  const handleDropAiPreview = useCallback(() => setAiPreview(null), []);

  const handleToggleWatch = useCallback(async () => {
    const next: OverlayConfig = { ...overlayConfig, liveFocusWatch: !overlayConfig.liveFocusWatch };
    const saved = await procabBackend.setOverlayConfig(next);
    setOverlayConfig(saved);
    setAiNote(saved.liveFocusWatch ? "LIVE WATCH ON" : "LIVE WATCH PAUSED");
  }, [overlayConfig]);

  const handleOpenStudio = useCallback(async () => {
    await procabBackend.openStudio(prompt);
  }, [prompt]);

  const handleSurfaceEnter = useCallback(() => {
    hoveringSurfaceRef.current = true;
    setClickThrough(false);
  }, [setClickThrough]);

  const handleSurfaceMove = useCallback(() => {
    if (!hoveringSurfaceRef.current || clickThroughRef.current) {
      hoveringSurfaceRef.current = true;
      setClickThrough(false);
    }
  }, [setClickThrough]);

  const handleSurfaceLeave = useCallback(() => {
    hoveringSurfaceRef.current = false;
    if (stageRef.current !== "card") {
      setClickThrough(true);
    }
  }, [setClickThrough]);

  const hasText = Boolean(prompt.trim());
  const scoreStrong = hasText && report.scores.overall >= 72;
  const badgeColor = !hasText ? "#5A564F" : fixCount > 0 ? (redCount > 0 ? "#E61E14" : "#FFD600") : "#16A34A";
  const badgeFg = badgeColor === "#FFD600" ? "#0D0D0D" : "#FFFFFF";

  const metrics: OverlayMetrics = {
    hasText,
    score: report.scores.overall,
    scoreStrong,
    redCount,
    yellowCount,
    greenCount,
    fixCount,
    badgeColor,
    badgeFg,
  };

  return {
    isDesktop,
    stage,
    dockAlign,
    boxActive,
    overlayConfig,
    surfaceLabel,
    hasLiveTarget,
    prompt,
    report,
    templates,
    visibleDiags,
    topFixes,
    metrics,
    activeDiagId,
    focusNonce,
    canUndo: undoStack.length > 0,
    pulseSeq,
    typingActive,
    cardMounted,
    cardVisible,
    aiMode,
    aiBusy,
    aiStreaming,
    aiElapsed,
    aiNote,
    aiPreview,
    setAiMode,
    setActiveDiagId,
    transitionToStage,
    handleSurfaceEnter,
    handleSurfaceMove,
    handleSurfaceLeave,
    commitPrompt,
    handleApplySuggestion,
    handleApplyInlineFix,
    handleDismiss,
    handleAddSpellWord,
    handleInsertTemplate,
    handleIgnoreCurrentApp,
    handleCutRed,
    handleAutoFix,
    handleUndo,
    handlePasteBack,
    handleCopyOnly,
    handleAiRewrite,
    handleCancelAi,
    handleDropAiPreview,
    handleToggleWatch,
    handleOpenStudio,
  };
}
