import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, RefreshCw, X } from "lucide-react";
import { useProcabStore } from "@/store/useProcabStore";
import { Button } from "@/components/ui/button";

export function SettingsDialog() {
  const {
    settingsOpen,
    setSettingsOpen,
    aiConfig,
    overlayConfig,
    ollamaOnline,
    ollamaModels,
    refreshOllama,
    saveAiConfig,
    saveOverlayConfig,
  } = useProcabStore();
  const [draft, setDraft] = useState(aiConfig);
  const [overlayDraft, setOverlayDraft] = useState(overlayConfig);

  useEffect(() => {
    if (settingsOpen) {
      setDraft(aiConfig);
      setOverlayDraft(overlayConfig);
    }
  }, [settingsOpen, aiConfig, overlayConfig]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await Promise.all([saveAiConfig(draft), saveOverlayConfig(overlayDraft)]);
    setSettingsOpen(false);
  }

  return (
    <AnimatePresence>
      {settingsOpen && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <motion.form
            key="settings-modal"
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: "spring", stiffness: 460, damping: 30 }}
            onSubmit={(e) => void handleSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="brutal-card-red max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-[var(--paper)] p-5"
          >
        <div className="mb-4 flex items-center justify-between border-b-2 border-[var(--ink)] pb-3">
          <div>
            <h2 className="font-display text-base font-black uppercase tracking-tight text-[var(--ink)]">
              Settings &amp; AI Brain
            </h2>
            <p className="text-[11.5px] font-medium text-[var(--ink-muted)]">
              Tier-1 rules run offline in &lt;5 ms. Tier-2 adds contextual Ollama rewrites.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(false)} aria-label="Close settings">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-col gap-3.5 text-xs">
          <div className="brutal-card-sm flex flex-col gap-2.5 bg-white p-3">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-widest text-[var(--red)]">
              <Layers className="h-3.5 w-3.5" />
              Always-On-Top Overlay (Wispr Mode)
            </div>
            <label htmlFor="cfg-overlay-enabled" className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--ink)]">Show floating pill over all apps</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Floats above Antigravity, Claude Code, VS Code, and Chrome.
                </div>
              </div>
              <input
                id="cfg-overlay-enabled"
                name="cfg-overlay-enabled"
                type="checkbox"
                checked={overlayDraft.enabled}
                onChange={(e) => setOverlayDraft({ ...overlayDraft, enabled: e.target.checked })}
                className="brutal-check shrink-0"
              />
            </label>
            <label htmlFor="cfg-live-focus" className="flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div>
                <div className="font-bold text-[var(--ink)]">Live text-box watch (all apps &amp; web)</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Uses Windows UI Automation to read focused prompt boxes in Antigravity, Claude, ChatGPT, and browsers. Skips passwords &amp; logs zero keystrokes.
                </div>
              </div>
              <input
                id="cfg-live-focus"
                name="cfg-live-focus"
                type="checkbox"
                checked={overlayDraft.liveFocusWatch}
                onChange={(e) => setOverlayDraft({ ...overlayDraft, liveFocusWatch: e.target.checked })}
                className="brutal-check shrink-0"
              />
            </label>
            <label htmlFor="cfg-prompt-only" className="flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div>
                <div className="font-bold text-[var(--ink)]">Prompt-only filter</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Only flags AI/coding boxes or technical prompting — ignores search bars, URLs, JSON, and casual chats.
                </div>
              </div>
              <input
                id="cfg-prompt-only"
                name="cfg-prompt-only"
                type="checkbox"
                checked={overlayDraft.promptOnly}
                onChange={(e) => setOverlayDraft({ ...overlayDraft, promptOnly: e.target.checked })}
                className="brutal-check shrink-0"
              />
            </label>
            <label htmlFor="cfg-clipboard-watch" className="flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div>
                <div className="font-bold text-[var(--ink)]">Auto-watch clipboard fallback</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Also updates the pill whenever you copy a prompt manually.
                </div>
              </div>
              <input
                id="cfg-clipboard-watch"
                name="cfg-clipboard-watch"
                type="checkbox"
                checked={overlayDraft.clipboardWatch}
                onChange={(e) => setOverlayDraft({ ...overlayDraft, clipboardWatch: e.target.checked })}
                className="brutal-check shrink-0"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase tracking-wider text-[var(--ink)]">
            Deep Rewrite Provider
            <select
              value={draft.provider}
              onChange={(e) => setDraft({ ...draft, provider: e.target.value as typeof draft.provider })}
              className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-sans text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--red)]"
            >
              <option value="ollama">Local Ollama (free, private, offline)</option>
              <option value="openai_compat">BYO OpenAI-Compatible API (optional)</option>
              <option value="off">Off (deterministic Tier-1 engine only)</option>
            </select>
          </label>

          {draft.provider === "ollama" && (
            <>
              <div className="brutal-card-sm flex items-center justify-between bg-white px-3 py-2">
                <div className="flex items-center gap-2 font-bold text-[var(--ink)]">
                  <span
                    className={`h-2.5 w-2.5 border border-[var(--ink)] ${ollamaOnline ? "bg-[var(--ink)]" : "bg-[var(--red)]"}`}
                  />
                  <span>
                    {ollamaOnline ? `Ollama online (${ollamaModels.length} models)` : "Ollama offline"}
                  </span>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void refreshOllama(draft.ollamaUrl)}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </Button>
              </div>

              <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase tracking-wider text-[var(--ink)]">
                Ollama URL
                <input
                  value={draft.ollamaUrl}
                  onChange={(e) => setDraft({ ...draft, ollamaUrl: e.target.value })}
                  className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
              </label>

              <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase tracking-wider text-[var(--ink)]">
                Model
                {ollamaModels.length > 0 ? (
                  <select
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                  >
                    {ollamaModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                  />
                )}
              </label>
            </>
          )}

          {draft.provider === "openai_compat" && (
            <>
              <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase tracking-wider text-[var(--ink)]">
                API Base URL
                <input
                  value={draft.apiBaseUrl}
                  onChange={(e) => setDraft({ ...draft, apiBaseUrl: e.target.value })}
                  className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
              </label>
              <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase tracking-wider text-[var(--ink)]">
                Model
                <input
                  value={draft.apiModel}
                  onChange={(e) => setDraft({ ...draft, apiModel: e.target.value })}
                  className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
              </label>
              <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase tracking-wider text-[var(--ink)]">
                API Key (stored locally on this PC only)
                <input
                  type="password"
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder="sk-..."
                  className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
              </label>
            </>
          )}

          <div className="border-2 border-[var(--ink)] bg-[var(--paper-dim)] px-3 py-2 text-[11px] font-semibold text-[var(--ink-soft)]">
            Global overlay hotkey:{" "}
            <kbd className="border-2 border-[var(--ink)] bg-white px-1.5 py-0.5 font-mono text-[10px] font-black text-[var(--ink)]">
              Ctrl+Shift+Space
            </kbd>{" "}
            · Command palette:{" "}
            <kbd className="border-2 border-[var(--ink)] bg-white px-1.5 py-0.5 font-mono text-[10px] font-black text-[var(--ink)]">
              Ctrl+K
            </kbd>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" className="rounded-full" onClick={() => setSettingsOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" className="rounded-full">
            Save settings
          </Button>
        </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
