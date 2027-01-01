import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ClipboardCopy, Layers, LocateFixed, Plus, RefreshCw, Sparkles, X } from "lucide-react";
import {
  chooseOllamaModel,
  classifyOllamaModel,
  CLOUD_PROVIDER_PRESETS,
  isRewriteCapable,
  PROCAB_CUSTOM_MODEL_NAME,
} from "@procab/engine";
import { useProcabStore } from "@/store/useProcabStore";
import { Button } from "@/components/ui/button";
import { DEFAULT_OVERLAY_HOTKEY, isElectronEnv, procabBackend } from "@/lib/storage";

const HOTKEY_PRESETS: readonly string[] = [
  DEFAULT_OVERLAY_HOTKEY,
  "CommandOrControl+Alt+Space",
  "CommandOrControl+Shift+P",
  "Alt+Shift+P",
];

export function SettingsDialog() {
  const {
    settingsOpen,
    setSettingsOpen,
    aiConfig,
    overlayConfig,
    hotkeyRegistered,
    watcherHealth,
    ollamaOnline,
    ollamaModels,
    refreshOllama,
    createLocalCoachModel,
    saveAiConfig,
    saveOverlayConfig,
    restartWatcher,
    resetOverlayPosition,
    notify,
  } = useProcabStore();
  const isDesktop = isElectronEnv();
  const [draft, setDraft] = useState(aiConfig);
  const [overlayDraft, setOverlayDraft] = useState(overlayConfig);
  const [ignoredInput, setIgnoredInput] = useState("");
  const [allowedInput, setAllowedInput] = useState("");
  const [buildingModel, setBuildingModel] = useState(false);

  const selectedTier = classifyOllamaModel(draft.ollamaModel);
  const fastRecommended = chooseOllamaModel("", ollamaModels);
  const bestBaseForCustom =
    ollamaModels.find((m) => !/^procab[-:]/i.test(m) && classifyOllamaModel(m) === "recommended") ??
    ollamaModels.find((m) => !/^procab[-:]/i.test(m) && isRewriteCapable(m)) ??
    null;

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (settingsOpen && !wasOpenRef.current) {
      setDraft(aiConfig);
      setOverlayDraft(overlayConfig);
    }
    wasOpenRef.current = settingsOpen;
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
            <label htmlFor="cfg-coding-agents-only" className="flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div>
                <div className="font-bold text-[var(--ink)]">Restrict live watch to coding agents only</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Tracks desktop IDEs and web coding agents (Claude, Replit, Lovable, v0, Bolt, ChatGPT, Gemini) via URL host and window title. Ignores WhatsApp, Discord, Gmail, and search bars.
                </div>
              </div>
              <input
                id="cfg-coding-agents-only"
                name="cfg-coding-agents-only"
                type="checkbox"
                checked={overlayDraft.codingAgentsOnly}
                onChange={(e) => setOverlayDraft({ ...overlayDraft, codingAgentsOnly: e.target.checked })}
                className="brutal-check shrink-0"
              />
            </label>
            <label htmlFor="cfg-auto-local-ai" className="flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div>
                <div className="font-bold text-[var(--ink)]">Auto-analyze with local Ollama on pause</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {draft.provider === "ollama"
                    ? "Runs local Ollama quietly after a 1.8 s typing pause (5+ words). Never auto-replaces text."
                    : "Locked off when using a cloud API or off mode so zero paid tokens burn automatically."}
                </div>
              </div>
              <input
                id="cfg-auto-local-ai"
                name="cfg-auto-local-ai"
                type="checkbox"
                disabled={draft.provider !== "ollama"}
                checked={draft.provider === "ollama" && overlayDraft.autoLocalAi}
                onChange={(e) => setOverlayDraft({ ...overlayDraft, autoLocalAi: e.target.checked })}
                className="brutal-check shrink-0 disabled:opacity-40"
              />
            </label>
            <div className="flex flex-col gap-1.5 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div className="font-bold text-[var(--ink)]">Custom Allowed Coding Agents / Domains</div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                Add extra browser domains or app names (e.g. replit.com, ai.internal.corp).
              </div>
              <div className="flex gap-1.5">
                <input
                  value={allowedInput}
                  onChange={(e) => setAllowedInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const clean = allowedInput.trim().toLowerCase();
                      if (clean && !overlayDraft.allowedAgents.includes(clean)) {
                        setOverlayDraft({ ...overlayDraft, allowedAgents: [...overlayDraft.allowedAgents, clean] });
                      }
                      setAllowedInput("");
                    }
                  }}
                  placeholder="Add domain or app (e.g. internal-ai.corp)…"
                  className="h-8 flex-1 border-2 border-[var(--ink)] bg-white px-2.5 font-mono text-[11px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 rounded-none px-2.5"
                  onClick={() => {
                    const clean = allowedInput.trim().toLowerCase();
                    if (clean && !overlayDraft.allowedAgents.includes(clean)) {
                      setOverlayDraft({ ...overlayDraft, allowedAgents: [...overlayDraft.allowedAgents, clean] });
                    }
                    setAllowedInput("");
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Allow
                </Button>
              </div>
              {overlayDraft.allowedAgents.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {overlayDraft.allowedAgents.map((agent) => (
                    <span
                      key={agent}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--ink)] bg-[#16A34A]/15 px-2 py-0.5 font-mono text-[10px] font-bold lowercase text-[var(--ink)]"
                    >
                      {agent}
                      <button
                        type="button"
                        onClick={() =>
                          setOverlayDraft({
                            ...overlayDraft,
                            allowedAgents: overlayDraft.allowedAgents.filter((x) => x !== agent),
                          })
                        }
                        className="cursor-pointer text-[var(--ink-muted)] hover:text-[var(--red)]"
                        aria-label={`Remove ${agent}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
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
            {isDesktop && (
              <label htmlFor="cfg-launch-login" className="flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-[var(--ink)]/30 pt-2">
                <div>
                  <div className="font-bold text-[var(--ink)]">Launch Procab on Windows startup</div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Starts automatically when you sign in so the floating orb is always ready.
                  </div>
                </div>
                <input
                  id="cfg-launch-login"
                  name="cfg-launch-login"
                  type="checkbox"
                  checked={overlayDraft.launchAtLogin}
                  onChange={(e) => setOverlayDraft({ ...overlayDraft, launchAtLogin: e.target.checked })}
                  className="brutal-check shrink-0"
                />
              </label>
            )}

            <div className="flex flex-col gap-1.5 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--ink)]">Global Quick-Fix Hotkey</span>
                {isDesktop && !hotkeyRegistered && (
                  <span className="rounded-full bg-[var(--red)] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
                    Conflict — pick another
                  </span>
                )}
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Global hotkey preset"
                  value={HOTKEY_PRESETS.includes(overlayDraft.hotkey) ? overlayDraft.hotkey : "__custom__"}
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") {
                      setOverlayDraft({ ...overlayDraft, hotkey: e.target.value });
                    }
                  }}
                  className="h-8 flex-1 border-2 border-[var(--ink)] bg-[var(--paper)] px-2 font-mono text-[11px] font-bold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                >
                  {HOTKEY_PRESETS.map((hk) => (
                    <option key={hk} value={hk}>
                      {hk.replace("CommandOrControl", "Ctrl")}
                    </option>
                  ))}
                  {!HOTKEY_PRESETS.includes(overlayDraft.hotkey) && (
                    <option value="__custom__">Custom ({overlayDraft.hotkey})</option>
                  )}
                </select>
                <input
                  aria-label="Custom Electron hotkey accelerator"
                  value={overlayDraft.hotkey}
                  onChange={(e) => setOverlayDraft({ ...overlayDraft, hotkey: e.target.value })}
                  placeholder="CommandOrControl+Shift+Space"
                  className="h-8 w-44 border-2 border-[var(--ink)] bg-white px-2 font-mono text-[10.5px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-dashed border-[var(--ink)]/30 pt-2">
              <div className="font-bold text-[var(--ink)]">Muted / Ignored Apps</div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                Skip live detection in specific apps (e.g. discord, whatsapp, slack, telegram).
              </div>
              <div className="flex gap-1.5">
                <input
                  value={ignoredInput}
                  onChange={(e) => setIgnoredInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const clean = ignoredInput.trim().toLowerCase();
                      if (clean && !overlayDraft.ignoredApps.includes(clean)) {
                        setOverlayDraft({ ...overlayDraft, ignoredApps: [...overlayDraft.ignoredApps, clean] });
                      }
                      setIgnoredInput("");
                    }
                  }}
                  placeholder="Add app name (e.g. discord)…"
                  className="h-8 flex-1 border-2 border-[var(--ink)] bg-white px-2.5 font-mono text-[11px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 rounded-none px-2.5"
                  onClick={() => {
                    const clean = ignoredInput.trim().toLowerCase();
                    if (clean && !overlayDraft.ignoredApps.includes(clean)) {
                      setOverlayDraft({ ...overlayDraft, ignoredApps: [...overlayDraft.ignoredApps, clean] });
                    }
                    setIgnoredInput("");
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Mute
                </Button>
              </div>
              {overlayDraft.ignoredApps.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {overlayDraft.ignoredApps.map((appName) => (
                    <span
                      key={appName}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--ink)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--ink)]"
                    >
                      {appName}
                      <button
                        type="button"
                        onClick={() =>
                          setOverlayDraft({
                            ...overlayDraft,
                            ignoredApps: overlayDraft.ignoredApps.filter((x) => x !== appName),
                          })
                        }
                        className="cursor-pointer text-[var(--ink-muted)] hover:text-[var(--red)]"
                        aria-label={`Unmute ${appName}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            {isDesktop && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[var(--ink)]/30 pt-2.5">
                <div className="flex items-center gap-2 font-mono text-[10px] font-black uppercase text-[var(--ink)]">
                  <span
                    className={`h-2.5 w-2.5 rounded-full border border-[var(--ink)] ${
                      watcherHealth.status === "running"
                        ? "bg-[#16A34A]"
                        : watcherHealth.status === "restarting" || watcherHealth.status === "starting"
                          ? "bg-[#FFD600]"
                          : watcherHealth.status === "failed"
                            ? "bg-[var(--red)]"
                            : "bg-[var(--paper-dim)]"
                    }`}
                  />
                  <span>
                    Watcher: {watcherHealth.status}
                    {watcherHealth.restartCount > 0 ? ` (${watcherHealth.restartCount}x)` : ""}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-6 rounded-full px-2.5 text-[10px]"
                    onClick={() => void restartWatcher()}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Restart
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-6 rounded-full px-2.5 text-[10px]"
                    onClick={() => void resetOverlayPosition()}
                  >
                    <LocateFixed className="h-3 w-3" />
                    Reset Orb
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-6 rounded-full px-2.5 text-[10px]"
                    onClick={() =>
                      void procabBackend
                        .getDiagnosticsSnapshot()
                        .then((snap) => navigator.clipboard.writeText(snap))
                        .then(() => notify("Copied sanitized diagnostics JSON"))
                        .catch(() => notify("Could not copy diagnostics"))
                    }
                  >
                    <ClipboardCopy className="h-3 w-3" />
                    Diagnostics
                  </Button>
                </div>
              </div>
            )}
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
                    {ollamaModels.map((m) => {
                      const tier = classifyOllamaModel(m);
                      const tag =
                        tier === "recommended"
                          ? " [Fast · Recommended]"
                          : tier === "reasoning_slow"
                            ? " [Slow reasoning — avoid]"
                            : tier === "cloud"
                              ? " [Cloud]"
                              : tier === "embedding"
                                ? " [Embedding — incompatible]"
                                : "";
                      return (
                        <option key={m} value={m}>
                          {m}
                          {tag}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    className="h-9 border-2 border-[var(--ink)] bg-white px-3 font-mono text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--red)]"
                  />
                )}
              </label>

              {!isRewriteCapable(draft.ollamaModel) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--ink)] bg-[#FFD600]/35 px-3 py-2 text-[11px] font-semibold text-[var(--ink)]">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--red)]" />
                    <span>
                      <strong>{draft.ollamaModel}</strong> ({selectedTier.replace("_", " ")}) is slow or incompatible for prompt rewrites.
                    </span>
                  </div>
                  {fastRecommended && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      className="h-6 rounded-full px-2.5 text-[10px]"
                      onClick={() => setDraft({ ...draft, ollamaModel: fastRecommended })}
                    >
                      Use {fastRecommended}
                    </Button>
                  )}
                </div>
              )}

              {ollamaOnline && bestBaseForCustom && (
                <div className="brutal-card-sm flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2">
                  <div className="text-[11px]">
                    <div className="font-bold text-[var(--ink)]">
                      Dedicated <code className="font-mono">{PROCAB_CUSTOM_MODEL_NAME}</code> Local Model
                    </div>
                    <div className="text-[10.5px] text-[var(--ink-muted)]">
                      Bakes Procab&apos;s coding-prompt contract &amp; low-temp params into Ollama from {bestBaseForCustom}.
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ink"
                    className="h-7 rounded-full px-3 text-[10px]"
                    disabled={buildingModel}
                    onClick={() => {
                      setBuildingModel(true);
                      void createLocalCoachModel(draft.ollamaUrl, bestBaseForCustom)
                        .then((ok) => {
                          if (ok) setDraft((d) => ({ ...d, ollamaModel: PROCAB_CUSTOM_MODEL_NAME }));
                        })
                        .finally(() => setBuildingModel(false));
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    {buildingModel ? "Building…" : `Build ${PROCAB_CUSTOM_MODEL_NAME}`}
                  </Button>
                </div>
              )}
            </>
          )}

          {draft.provider === "openai_compat" && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] font-black uppercase tracking-wider text-[var(--ink-muted)]">
                  Quick Provider Presets
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CLOUD_PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          apiBaseUrl: preset.apiBaseUrl,
                          apiModel: preset.apiModel,
                        })
                      }
                      className="cursor-pointer rounded-full border-2 border-[var(--ink)] bg-white px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-white"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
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
