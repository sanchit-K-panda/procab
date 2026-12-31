import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookmarkPlus,
  ChevronDown,
  Code2,
  Command,
  Copy,
  Eraser,
  FileCode2,
  Layers,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { structurePrompt, type AudienceLevel, type PromptDiagnostic, type SuggestionOption, type TargetAgent } from "@procab/engine";
import {
  getVisibleDiagnostics,
  SAMPLE_PROMPTS,
  useProcabStore,
  type ActiveTab,
} from "@/store/useProcabStore";
import { applyDiagnosticEdit, PromptEditor } from "@/components/PromptEditor";
import { ScorePanel } from "@/components/ScorePanel";
import { DiagnosticsRail } from "@/components/DiagnosticsRail";
import { DictionaryView } from "@/components/DictionaryView";
import { HistoryView } from "@/components/HistoryView";
import { PlaybookView } from "@/components/PlaybookView";
import { AiDiffPanel } from "@/components/AiDiffPanel";
import { SettingsDialog } from "@/components/SettingsDialog";
import { CommandPalette } from "@/components/CommandPalette";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { StartupSplash } from "@/components/StartupSplash";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isElectronEnv } from "@/lib/storage";
import { addCustomSpellWords } from "@/lib/spell";

const TABS: readonly { id: ActiveTab; label: string }[] = [
  { id: "editor", label: "Editor" },
  { id: "dictionary", label: "Dictionary" },
  { id: "history", label: "History" },
  { id: "playbook", label: "Playbook" },
];

export function App() {
  const store = useProcabStore();
  const [focusSpan, setFocusSpan] = useState<{ start: number; end: number; nonce: number } | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return localStorage.getItem("procab_seen_guide") !== "1";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    void store.boot();
    if (!window.procabApi) return;
    const unsubPrompt = window.procabApi.onStudioPrompt((text) => {
      useProcabStore.getState().setActiveTab("editor");
      useProcabStore.getState().setPrompt(text, { pushUndo: true, clearDismissed: true });
      useProcabStore.getState().notify("Loaded from floating orb");
    });
    const unsubOverlay = window.procabApi.onOverlayState((state) => {
      useProcabStore.setState({
        overlayConfig: state.config,
        ...(typeof state.hotkeyRegistered === "boolean" ? { hotkeyRegistered: state.hotkeyRegistered } : {}),
      });
    });
    const unsubWatcher = window.procabApi.onWatcherHealth((watcherHealth) => {
      useProcabStore.setState({ watcherHealth });
    });
    const unsubSpell = window.procabApi.onSpellWordsUpdated((customSpellWords) => {
      addCustomSpellWords(customSpellWords);
      useProcabStore.setState({ customSpellWords });
      useProcabStore.getState().reanalyze();
    });
    return () => {
      unsubPrompt();
      unsubOverlay();
      unsubWatcher();
      unsubSpell();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useProcabStore.getState().setPaletteOpen(!useProcabStore.getState().paletteOpen);
      } else if (e.key === "Escape") {
        useProcabStore.getState().setPaletteOpen(false);
        useProcabStore.getState().setSettingsOpen(false);
        useProcabStore.getState().setDiffOpen(false);
        setOptionsOpen(false);
        setFormatOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleDiags = useMemo(
    () => getVisibleDiagnostics({ report: store.report, dismissed: store.dismissed }),
    [store.report, store.dismissed],
  );

  const dismissGuide = () => {
    setShowGuide(false);
    try {
      localStorage.setItem("procab_seen_guide", "1");
    } catch {
      // Ignore storage errors.
    }
  };

  const handleApplySuggestion = (diag: PromptDiagnostic, sug: SuggestionOption) => {
    const next = applyDiagnosticEdit(store.prompt, diag, sug);
    if (next === null) return;
    store.setPrompt(next, { pushUndo: true });
    store.setActiveDiagId(null);
    store.notify(
      sug.action === "structure_md"
        ? "Structured as Markdown"
        : sug.action === "structure_xml"
          ? "Structured as XML"
          : sug.kind === "delete"
            ? "Removed filler"
            : `Updated to "${sug.label}"`,
    );
  };

  const handleCopy = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      store.notify("Copied to clipboard!");
    } catch {
      store.notify("Copy failed");
    }
  };

  return (
    <div
      className="paper-canvas relative h-screen overflow-hidden text-[var(--ink)]"
      onClick={() => {
        if (optionsOpen) setOptionsOpen(false);
        if (formatOpen) setFormatOpen(false);
      }}
    >
      <motion.div
        initial={false}
        animate={showSplash ? { scale: 0.965 } : { scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.72 }}
        className="flex h-full flex-col overflow-hidden"
      >
      {/* Calm, uncluttered Top Bar */}
      <header
        className={cn(
          "app-drag-region flex h-12 shrink-0 items-center justify-between gap-4 border-b-[2.5px] border-[var(--ink)] bg-white px-4",
          isElectronEnv() && "pr-36",
        )}
      >
        <div className="flex items-center gap-2">
          <CrayonCursorMark size={28} className="shrink-0" />
          <span className="font-display text-[17px] font-black tracking-tight text-[var(--ink)]">
            Procab
          </span>
        </div>

        <nav className="app-no-drag flex items-center gap-1">
          {TABS.map((t) => {
            const active = store.activeTab === t.id;
            return (
              <motion.button
                key={t.id}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => store.setActiveTab(t.id)}
                className={cn(
                  "relative cursor-pointer rounded-full border-2 border-transparent px-3.5 py-1 text-[11px] font-bold transition-colors",
                  active
                    ? "text-white"
                    : "text-[var(--ink-soft)] hover:border-[var(--ink)]/30 hover:bg-[var(--paper)]",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="studio-nav-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 32, mass: 0.7 }}
                    className="absolute inset-0 rounded-full border-2 border-[var(--ink)] bg-[var(--ink)] shadow-[2px_2px_0px_#E61E14]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </motion.button>
            );
          })}
        </nav>

        <div className="app-no-drag flex items-center gap-1.5">
          <Button
            variant={isElectronEnv() && store.overlayConfig.enabled ? "primary" : "secondary"}
            size="sm"
            className="rounded-full"
            onClick={() => void store.toggleOverlay()}
            aria-label="Toggle floating cursor orb"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Orb</span>
          </Button>
          <button
            type="button"
            onClick={() => store.setPaletteOpen(true)}
            className="hidden h-7 cursor-pointer items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 text-[10.5px] font-bold text-[var(--ink)] transition hover:bg-white md:inline-flex"
            aria-label="Open quick command palette"
          >
            <Command className="h-3 w-3" />
            <span className="font-mono text-[9.5px]">Ctrl+K</span>
          </button>
          <button
            type="button"
            onClick={() => store.setSettingsOpen(true)}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border-2 border-[var(--ink)] bg-white px-2.5 text-[11px] font-bold text-[var(--ink)] transition hover:bg-[var(--paper-dim)]"
            aria-label="Open settings"
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full border border-[var(--ink)]/50",
                store.aiConfig.provider === "off"
                  ? "bg-[var(--paper-dim)]"
                  : store.ollamaOnline || store.aiConfig.provider === "openai_compat"
                    ? "bg-[#16A34A]"
                    : "bg-[var(--red)]",
              )}
            />
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Animated Tab Views */}
      <AnimatePresence mode="popLayout">
      {store.activeTab === "editor" && (
        <motion.main
          key="view-editor"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden min-[860px]:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.85fr)]"
        >
          {/* Left Editor Column */}
          <section className="flex min-h-0 min-w-0 flex-col gap-3 border-b-[2.5px] border-[var(--ink)] p-4 min-[860px]:border-b-0 min-[860px]:border-r-[2.5px]">
            {/* One-time beginner quick guide */}
            <AnimatePresence>
              {showGuide && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[var(--ink)] bg-white px-3.5 py-2 text-[11px] shadow-[2px_3px_0px_#0D0D0D]"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-medium text-[var(--ink-soft)]">
                    <span className="font-bold text-[var(--ink)]">Guide:</span>
                    <span>
                      <i className="mr-1 inline-block h-2 w-2 rounded-full bg-[var(--red)]" />
                      Red = cut
                    </span>
                    <span>
                      <i className="mr-1 inline-block h-2 w-2 rounded-full border border-[var(--ink)]/50 bg-[#FFD600]" />
                      Yellow = improve
                    </span>
                    <span>
                      <i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#16A34A]" />
                      Green = keep
                    </span>
                    <span className="hidden 2xl:inline text-[var(--ink-muted)]">
                      · Click the floating <strong>Orb</strong> over other apps anytime
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={dismissGuide}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--ink)] bg-[var(--paper)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--ink)] hover:bg-[var(--ink)] hover:text-white"
                  >
                    Got it
                    <X className="h-3 w-3" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Minimal Editor Toolbar: Samples + Context Strip (Stack / Agent / Explain) + Options */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  id="sample-picker"
                  name="sample-picker"
                  aria-label="Try sample prompt"
                  defaultValue=""
                  onChange={(e) => {
                    const key = e.target.value;
                    if (!key) return;
                    const sample = SAMPLE_PROMPTS[key];
                    if (sample) {
                      store.setPrompt(sample.text, { pushUndo: true, clearDismissed: true });
                    }
                    e.target.value = "";
                  }}
                  className="h-7 cursor-pointer rounded-full border-2 border-[var(--ink)] bg-white px-2.5 pr-5 text-[10.5px] font-bold text-[var(--ink)] outline-none hover:bg-[var(--paper-dim)]"
                >
                  <option value="">Try sample…</option>
                  {Object.entries(SAMPLE_PROMPTS).map(([key, sample]) => (
                    <option key={key} value={key}>
                      {sample.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Project tech stack context"
                  value={store.contextProfile.stack}
                  onChange={(e) => store.setContextProfile({ stack: e.target.value })}
                  className="h-7 cursor-pointer rounded-full border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 text-[10.5px] font-bold text-[var(--ink)] outline-none hover:bg-white"
                >
                  <option value="">Stack: Auto</option>
                  <option value="React, TypeScript, Tailwind">React + TS</option>
                  <option value="Next.js, TypeScript, PostgreSQL">Next.js + SQL</option>
                  <option value="Python, FastAPI, Pytest">Python + FastAPI</option>
                  <option value="Node.js, TypeScript, SQLite">Node + TS</option>
                  <option value="Electron, React, TypeScript">Electron + React</option>
                  <option value="Rust, Tokio">Rust</option>
                </select>

                <select
                  aria-label="Target AI coding agent"
                  value={store.contextProfile.targetAgent}
                  onChange={(e) => store.setContextProfile({ targetAgent: e.target.value as TargetAgent })}
                  className="h-7 cursor-pointer rounded-full border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 text-[10.5px] font-bold text-[var(--ink)] outline-none hover:bg-white"
                >
                  <option value="auto">Agent: Auto</option>
                  <option value="antigravity">Antigravity</option>
                  <option value="cursor">Cursor</option>
                  <option value="claude_code">Claude Code</option>
                  <option value="chatgpt">ChatGPT</option>
                  <option value="copilot">Copilot</option>
                </select>

                <button
                  type="button"
                  onClick={() =>
                    store.setContextProfile({
                      audience: (store.contextProfile.audience === "beginner" ? "pro" : "beginner") as AudienceLevel,
                    })
                  }
                  className={cn(
                    "h-7 cursor-pointer rounded-full border-2 border-[var(--ink)] px-2.5 font-mono text-[10px] font-black uppercase transition",
                    store.contextProfile.audience === "beginner"
                      ? "bg-[#FFD600] text-[#0D0D0D]"
                      : "bg-white text-[var(--ink)] hover:bg-[var(--paper-dim)]",
                  )}
                  aria-label="Toggle beginner explanations vs compact pro mode"
                >
                  {store.contextProfile.audience === "beginner" ? "Learn: ON" : "Pro Mode"}
                </button>
              </div>

              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setFormatOpen(false);
                    setOptionsOpen((o) => !o);
                  }}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border-2 border-[var(--ink)] bg-white px-3 text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--paper-dim)]"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Options
                </button>
                <AnimatePresence>
                  {optionsOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      transition={{ duration: 0.12 }}
                      className="absolute right-0 top-9 z-30 flex w-52 flex-col gap-2 rounded-2xl border-2 border-[var(--ink)] bg-white p-3 text-[11.5px] font-semibold shadow-[4px_4px_0px_#0D0D0D]"
                    >
                      {(
                        [
                          ["fuzzy", "Catch minor typos"],
                          ["showStrengths", "Highlight good (green)"],
                          ["includeCode", "Scan inside code blocks"],
                        ] as const
                      ).map(([key, label]) => (
                        <label
                          key={key}
                          htmlFor={`opt-${key}`}
                          className="flex cursor-pointer select-none items-center justify-between gap-2 text-[var(--ink)]"
                        >
                          <span>{label}</span>
                          <input
                            id={`opt-${key}`}
                            name={`opt-${key}`}
                            type="checkbox"
                            checked={store[key]}
                            onChange={() => store.toggleOption(key)}
                            className="brutal-check shrink-0"
                          />
                        </label>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <div className="brutal-card min-h-[240px] flex-1 overflow-hidden rounded-2xl focus-within:shadow-[4px_5px_0px_#0D0D0D]">
              <PromptEditor
                value={store.prompt}
                diagnostics={visibleDiags}
                activeId={store.activeDiagId}
                onChange={(next) => store.setPrompt(next)}
                onSelectDiag={store.setActiveDiagId}
                onApplySuggestion={handleApplySuggestion}
                onDismiss={store.dismissDiag}
                onAddSpellWord={(word) => void store.addSpellWord(word)}
                focusSpan={focusSpan}
              />
            </div>

            {/* Clean Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="ai" className="rounded-full" onClick={() => void store.runAiRewrite("surgical")}>
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Rewrite
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    if (store.report.rewrittenPrompt !== store.prompt) {
                      store.setPrompt(store.report.rewrittenPrompt, { pushUndo: true });
                      store.notify("Applied instant upgrades");
                    } else {
                      store.notify("Already clean");
                    }
                  }}
                >
                  <Wand2 className="h-3 w-3" />
                  Auto-Fix
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    if (store.report.safeFixedPrompt !== store.prompt) {
                      store.setPrompt(store.report.safeFixedPrompt, { pushUndo: true });
                      store.notify("Removed red filler");
                    } else {
                      store.notify("No filler found");
                    }
                  }}
                >
                  Cut Red
                </Button>

                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="rounded-full"
                    onClick={() => {
                      setOptionsOpen(false);
                      setFormatOpen((o) => !o);
                    }}
                  >
                    More
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                  <AnimatePresence>
                    {formatOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.96 }}
                        transition={{ duration: 0.12 }}
                        className="absolute bottom-9 left-0 z-30 flex w-44 flex-col gap-1 rounded-2xl border-2 border-[var(--ink)] bg-white p-1.5 text-[11.5px] font-bold shadow-[4px_4px_0px_#0D0D0D]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFormatOpen(false);
                            if (!store.prompt.trim()) return;
                            store.setPrompt(structurePrompt(store.prompt, "markdown"), { pushUndo: true });
                            store.notify("Structured as Markdown");
                          }}
                          className="flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--paper-dim)]"
                        >
                          <FileCode2 className="h-3.5 w-3.5" />
                          Structure (Markdown)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormatOpen(false);
                            if (!store.prompt.trim()) return;
                            store.setPrompt(structurePrompt(store.prompt, "xml"), { pushUndo: true });
                            store.notify("Structured as XML");
                          }}
                          className="flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--paper-dim)]"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          Structure (XML)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormatOpen(false);
                            if (!store.prompt.trim()) return;
                            void store.saveSnapshot();
                            store.notify("Saved to history");
                          }}
                          className="flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--paper-dim)]"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          Save snapshot
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  disabled={store.undoStack.length === 0}
                  onClick={store.undo}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  aria-label="Clear prompt"
                  onClick={() => store.setPrompt("", { pushUndo: true, clearDismissed: true })}
                >
                  <Eraser className="h-3.5 w-3.5" />
                </Button>
                <Button variant="primary" className="rounded-full" onClick={() => void handleCopy(store.prompt)}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </Button>
              </div>
            </div>
          </section>

          {/* Right Assistant Rail */}
          <aside className="flex min-h-0 flex-col gap-3 p-4">
            <ScorePanel report={store.report} />
            <DiagnosticsRail
              hasText={Boolean(store.prompt.trim())}
              diagnostics={visibleDiags}
              docChecks={store.report.docChecks}
              filter={store.filter}
              activeId={store.activeDiagId}
              audience={store.contextProfile.audience}
              onFilter={store.setFilter}
              onSelect={(diag) => {
                store.setActiveDiagId(diag.id);
                setFocusSpan({ start: diag.start, end: diag.end, nonce: Date.now() });
              }}
              onApply={handleApplySuggestion}
              onDismiss={store.dismissDiag}
              onAddSpellWord={(word) => void store.addSpellWord(word)}
              onInsertSnippet={(snippet, title) => {
                store.setPrompt(store.prompt.trimEnd() + snippet, { pushUndo: true });
                store.notify(`Added: ${title}`);
              }}
            />
          </aside>
        </motion.main>
      )}

      {store.activeTab === "dictionary" && (
        <motion.div
          key="view-dictionary"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <DictionaryView />
        </motion.div>
      )}
      {store.activeTab === "history" && (
        <motion.div
          key="view-history"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <HistoryView />
        </motion.div>
      )}
      {store.activeTab === "playbook" && (
        <motion.div
          key="view-playbook"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <PlaybookView />
        </motion.div>
      )}
      </AnimatePresence>

      {/* Calm Status Bar */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t-2 border-[var(--ink)] bg-white px-4 text-[10.5px] font-semibold text-[var(--ink-soft)]">
        <div className="flex items-center gap-3">
          {store.activeTab === "editor" ? (
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-[var(--red)]" />
                Remove
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full border border-[var(--ink)]/50 bg-[#FFD600]" />
                Change
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-[#16A34A]" />
                Good
              </span>
            </span>
          ) : (
            <span>{store.stats ? `${store.stats.entries} terms loaded offline` : "Loading…"}</span>
          )}
        </div>
        {store.activeTab === "editor" ? (
          <div className="flex items-center gap-3 font-mono text-[10px] tabular-nums">
            <span>
              {store.report.wordCount}w · ~{store.report.tokenEstimate} tok
            </span>
            <span className="text-[var(--ink-muted)]">{store.report.elapsedMs.toFixed(1)} ms</span>
          </div>
        ) : (
          <div className="font-mono text-[10px] text-[var(--ink-muted)]">
            {store.aiConfig.provider === "ollama"
              ? `${store.aiConfig.ollamaModel} · ${store.ollamaOnline ? "online" : "offline"}`
              : store.aiConfig.provider}
          </div>
        )}
      </footer>

      {store.diffOpen && (
        <AiDiffPanel
          original={store.prompt}
          result={store.aiResult}
          loading={store.aiLoading}
          streamText={store.aiStreamText}
          error={store.aiError}
          modelName={store.aiConfig.provider === "ollama" ? store.aiConfig.ollamaModel : store.aiConfig.apiModel}
          onAccept={store.acceptAiRewrite}
          onCopy={(t) => void handleCopy(t)}
          onRetry={() => void store.runAiRewrite()}
          onCancel={store.cancelAiRewrite}
          onOpenSettings={() => store.setSettingsOpen(true)}
          onClose={() => store.setDiffOpen(false)}
        />
      )}

      <SettingsDialog />
      <CommandPalette />

      <AnimatePresence>
        {store.toast && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded-full border-2 border-[var(--ink)] bg-[var(--ink)] px-4 py-1.5 text-xs font-bold text-white shadow-[3px_3px_0px_#E61E14]"
          >
            {store.toast}
          </motion.div>
        )}
      </AnimatePresence>
      </motion.div>

      {showSplash && <StartupSplash onComplete={() => setShowSplash(false)} />}
    </div>
  );
}
