import { Command } from "cmdk";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Clock, FileCode2, History, Layers, Settings, Sparkles, Wand2 } from "lucide-react";
import { SAMPLE_PROMPTS, useProcabStore } from "@/store/useProcabStore";

export function CommandPalette() {
  const {
    paletteOpen,
    setPaletteOpen,
    setActiveTab,
    toggleOverlay,
    setSettingsOpen,
    runAiRewrite,
    setPrompt,
    report,
    notify,
  } = useProcabStore();

  const run = (fn: () => void) => {
    setPaletteOpen(false);
    fn();
  };

  return (
    <AnimatePresence>
      {paletteOpen && (
        <motion.div
          key="palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-[15vh]"
          onClick={() => setPaletteOpen(false)}
        >
          <motion.div
            key="palette-modal"
            initial={{ opacity: 0, scale: 0.94, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: "spring", stiffness: 460, damping: 30 }}
            className="brutal-card-red w-full max-w-lg overflow-hidden rounded-3xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
        <Command label="Procab Commands">
          <div className="border-b-[2.5px] border-[var(--ink)]">
            <Command.Input autoFocus placeholder="TYPE A COMMAND OR REWRITE MODE…" />
          </div>
          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="p-6 text-center font-mono text-xs font-bold uppercase text-[var(--ink-muted)]">
              No matching commands.
            </Command.Empty>

            <Command.Group heading="Local AI Rewrite (Ollama)">
              <Command.Item onSelect={() => run(() => void runAiRewrite("surgical"))}>
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--red)]" /> AI Rewrite: Surgical
                </span>
                <span className="font-mono text-[10.5px] uppercase text-[var(--ink-muted)]">Minimal edits</span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => void runAiRewrite("concise"))}>
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--red)]" /> AI Rewrite: Concise
                </span>
                <span className="font-mono text-[10.5px] uppercase text-[var(--ink-muted)]">Max density</span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => void runAiRewrite("structured_xml"))}>
                <span className="flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-[var(--ink)]" /> AI Rewrite: XML Tags
                </span>
                <span className="font-mono text-[10.5px] uppercase text-[var(--ink-muted)]">Claude ready</span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => void runAiRewrite("spec"))}>
                <span className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-[var(--red)]" /> AI Rewrite: Mini Spec
                </span>
                <span className="font-mono text-[10.5px] uppercase text-[var(--ink-muted)]">Test criteria</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Quick Edits">
              <Command.Item
                onSelect={() =>
                  run(() => {
                    setPrompt(report.safeFixedPrompt, { pushUndo: true });
                    notify("Cut filler");
                  })
                }
              >
                <span className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4" /> Cut filler &amp; hedges
                </span>
              </Command.Item>
              <Command.Item
                onSelect={() =>
                  run(() => {
                    setPrompt(report.rewrittenPrompt, { pushUndo: true });
                    notify("Applied top upgrades");
                  })
                }
              >
                <span className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4" /> Auto-fix (Tier-1 instant)
                </span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Overlay & Navigation">
              <Command.Item onSelect={() => run(() => void toggleOverlay())}>
                <span className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[var(--red)]" /> Toggle Floating Overlay Pill
                </span>
                <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">Ctrl+Shift+Space</span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => setActiveTab("editor"))}>
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" /> Editor Studio
                </span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => setActiveTab("dictionary"))}>
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4" /> Dictionary
                </span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => setActiveTab("history"))}>
                <span className="flex items-center gap-2">
                  <History className="h-4 w-4" /> History
                </span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => setActiveTab("playbook"))}>
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4" /> Playbook
                </span>
              </Command.Item>
              <Command.Item onSelect={() => run(() => setSettingsOpen(true))}>
                <span className="flex items-center gap-2">
                  <Settings className="h-4 w-4" /> Settings &amp; AI Brain
                </span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Load Sample">
              {Object.entries(SAMPLE_PROMPTS).map(([key, sample]) => (
                <Command.Item
                  key={key}
                  onSelect={() =>
                    run(() => {
                      setActiveTab("editor");
                      setPrompt(sample.text, { pushUndo: true, clearDismissed: true });
                    })
                  }
                >
                  <span>Sample: {sample.label}</span>
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
