import { create } from "zustand";
import {
  AiConfigSchema,
  analyzePrompt,
  chooseOllamaModel,
  collectVocabWords,
  DEFAULT_CONTEXT_PROFILE,
  isRewriteCapable,
  NewVocabEntryInputSchema,
  SEED_TEMPLATES,
  SEED_VOCAB,
  VocabIndex,
  type AiConfig,
  type AiRewriteResult,
  type AnalysisReport,
  type DiagnosticCategory,
  type HistoryItem,
  type NewPromptTemplateInput,
  type NewVocabEntryInput,
  type PromptContextProfile,
  type PromptDiagnostic,
  type PromptTemplate,
  type RewriteMode,
  type StoreStats,
  type VocabEntry,
} from "@procab/engine";
import { DEFAULT_OVERLAY_HOTKEY, procabBackend, type OverlayConfig, type WatcherHealth } from "@/lib/storage";
import { formatOverlayError } from "@/lib/overlayHelpers";
import { addCustomSpellWords, getSpellChecker, loadSpellChecker, subscribeSpell } from "@/lib/spell";

export type ActiveTab = "editor" | "dictionary" | "history" | "playbook";
export type FilterCategory = "all" | "remove" | "change" | "good" | DiagnosticCategory;

export const SAMPLE_PROMPTS: Readonly<Record<string, { label: string; text: string }>> = {
  messy: {
    label: "Messy API",
    text:
      "Hey, can you please maybe wait until user stops typing before calling the search API? " +
      "It should be fast and robust. Also stop running a query inside a loop, and remember the result of the expensive pure calculation. " +
      "Oh and leave `insert or update` inside code untouched.",
  },
  bug: {
    label: "Vague Bug",
    text:
      "Fix this! The checkout endpoint is broken and sometimes two requests run at the same time and overwrite each other. " +
      "Please make it robust and handle errors properly, etc.",
  },
  security: {
    label: "Security",
    text:
      "Could you please write a clean file upload endpoint that stops users from using ../ to read files outside the uploads folder, " +
      "dont put variables in sql string, don't run shell string with user input, and hide secrets in logs.",
  },
  refactor: {
    label: "Refactor",
    text:
      "Please help me clean up this long function and make it nicer, flatten nested ifs, remove unused code, " +
      "and don't touch unrelated code. Make sure it works well when done.",
  },
};

function dismissKey(d: PromptDiagnostic): string {
  return `${d.ruleId}::${d.original.toLowerCase()}`;
}

interface ProcabState {
  // Data
  entries: VocabEntry[];
  index: VocabIndex;
  stats: StoreStats | null;
  history: HistoryItem[];
  templates: PromptTemplate[];
  customSpellWords: string[];
  // Editor
  prompt: string;
  undoStack: string[];
  report: AnalysisReport;
  activeDiagId: string | null;
  dismissed: Set<string>;
  filter: FilterCategory;
  fuzzy: boolean;
  showStrengths: boolean;
  includeCode: boolean;
  // UI
  activeTab: ActiveTab;
  paletteOpen: boolean;
  settingsOpen: boolean;
  toast: string | null;
  overlayConfig: OverlayConfig;
  hotkeyRegistered: boolean;
  watcherHealth: WatcherHealth;
  // AI (Tier 2/3)
  aiConfig: AiConfig;
  contextProfile: PromptContextProfile;
  ollamaOnline: boolean;
  ollamaModels: string[];
  aiLoading: boolean;
  aiStreamText: string;
  aiError: string | null;
  aiResult: AiRewriteResult | null;
  aiMode: RewriteMode;
  diffOpen: boolean;
  // Actions
  boot: () => Promise<void>;
  setPrompt: (text: string, opts?: { pushUndo?: boolean; clearDismissed?: boolean }) => void;
  undo: () => void;
  reanalyze: () => void;
  setFilter: (filter: FilterCategory) => void;
  setActiveDiagId: (id: string | null) => void;
  dismissDiag: (d: PromptDiagnostic) => void;
  toggleOption: (key: "fuzzy" | "showStrengths" | "includeCode") => void;
  setActiveTab: (tab: ActiveTab) => void;
  setPaletteOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  notify: (msg: string) => void;
  saveOverlayConfig: (cfg: OverlayConfig) => Promise<void>;
  toggleOverlay: () => Promise<void>;
  restartWatcher: () => Promise<void>;
  resetOverlayPosition: () => Promise<void>;
  setAiMode: (mode: RewriteMode) => void;
  setContextProfile: (patch: Partial<PromptContextProfile>) => void;
  setDiffOpen: (open: boolean) => void;
  runAiRewrite: (mode?: RewriteMode) => Promise<void>;
  cancelAiRewrite: () => void;
  acceptAiRewrite: () => void;
  refreshOllama: (url?: string) => Promise<void>;
  createLocalCoachModel: (baseUrl: string, baseModel: string) => Promise<boolean>;
  saveAiConfig: (cfg: AiConfig) => Promise<void>;
  addUserEntry: (input: NewVocabEntryInput) => Promise<VocabEntry>;
  deleteUserEntry: (id: string) => Promise<void>;
  addSpellWord: (word: string) => Promise<void>;
  removeSpellWord: (word: string) => Promise<void>;
  saveTemplate: (input: NewPromptTemplateInput) => Promise<PromptTemplate>;
  deleteTemplate: (id: string) => Promise<void>;
  exportVocabularyJson: () => string;
  importVocabularyJson: (rawJson: string) => Promise<{ entriesImported: number; wordsImported: number }>;
  saveSnapshot: (rewritten?: string) => Promise<void>;
  clearHistory: () => Promise<void>;
}

const initialIndex = new VocabIndex(SEED_VOCAB);
const initialDraft = (() => {
  try {
    return localStorage.getItem("procab_v2_draft") ?? SAMPLE_PROMPTS.messy!.text;
  } catch {
    return SAMPLE_PROMPTS.messy!.text;
  }
})();

const initialProfile: PromptContextProfile = (() => {
  try {
    const raw = localStorage.getItem("procab_v2_context_profile");
    if (!raw) return DEFAULT_CONTEXT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<PromptContextProfile>;
    return {
      stack: typeof parsed.stack === "string" ? parsed.stack : "",
      targetAgent: parsed.targetAgent ?? "auto",
      audience: parsed.audience === "pro" ? "pro" : "beginner",
    };
  } catch {
    return DEFAULT_CONTEXT_PROFILE;
  }
})();

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let spellIdleTimer: ReturnType<typeof setTimeout> | null = null;
let activeStudioAbort: AbortController | null = null;
let spellUnsubscribed = false;

function runAnalysis(
  text: string,
  index: VocabIndex,
  opts: { fuzzy: boolean; showStrengths: boolean; includeCode: boolean; includeTrailing: boolean },
): AnalysisReport {
  return analyzePrompt(text, index, {
    fuzzy: opts.fuzzy,
    showStrengths: opts.showStrengths,
    includeCode: opts.includeCode,
    spell: getSpellChecker() ?? undefined,
    spellIncludeTrailing: opts.includeTrailing,
  });
}

export const useProcabStore = create<ProcabState>((set, get) => ({
  entries: [...SEED_VOCAB],
  index: initialIndex,
  stats: null,
  history: [],
  templates: [...SEED_TEMPLATES],
  customSpellWords: [],

  prompt: initialDraft,
  undoStack: [],
  report: analyzePrompt(initialDraft, initialIndex),
  activeDiagId: null,
  dismissed: new Set(),
  filter: "all",
  fuzzy: false,
  showStrengths: true,
  includeCode: false,

  activeTab: (() => {
    try {
      const t = new URLSearchParams(window.location.search).get("tab");
      return t === "dictionary" || t === "history" || t === "playbook" ? t : "editor";
    } catch {
      return "editor";
    }
  })(),
  paletteOpen: false,
  settingsOpen: false,
  toast: null,
  overlayConfig: {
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
  },
  hotkeyRegistered: true,
  watcherHealth: { status: "idle", restartCount: 0, lastError: null, lastReadyAt: null },

  aiConfig: AiConfigSchema.parse({}),
  contextProfile: initialProfile,
  ollamaOnline: false,
  ollamaModels: [],
  aiLoading: false,
  aiStreamText: "",
  aiError: null,
  aiResult: null,
  aiMode: "surgical",
  diffOpen: false,

  async boot() {
    const [entries, stats, history, templates, customSpellWords, aiConfig, overlayConfig, watcherHealth] =
      await Promise.all([
        procabBackend.listEntries(),
        procabBackend.getStats(),
        procabBackend.listHistory(),
        procabBackend.listTemplates(),
        procabBackend.listSpellWords(),
        procabBackend.getAiConfig(),
        procabBackend.getOverlayConfig(),
        procabBackend.getWatcherHealth(),
      ]);
    const index = new VocabIndex(entries);
    addCustomSpellWords(customSpellWords);
    const { prompt, fuzzy, showStrengths, includeCode } = get();
    set({
      entries,
      index,
      stats,
      history,
      templates,
      customSpellWords,
      aiConfig,
      overlayConfig,
      watcherHealth,
      report: runAnalysis(prompt, index, { fuzzy, showStrengths, includeCode, includeTrailing: true }),
    });
    if (!spellUnsubscribed) {
      spellUnsubscribed = true;
      subscribeSpell(() => get().reanalyze());
    }
    void loadSpellChecker(entries, customSpellWords).catch(() => undefined);
    void get().refreshOllama(aiConfig.ollamaUrl);
  },

  setPrompt(text, opts) {
    const prev = get().prompt;
    const undoStack = opts?.pushUndo && prev !== text ? [...get().undoStack.slice(-39), prev] : get().undoStack;
    const dismissed = opts?.clearDismissed ? new Set<string>() : get().dismissed;
    const { index, fuzzy, showStrengths, includeCode } = get();
    const isBulkEdit = Math.abs(text.length - prev.length) > 2;
    const report = runAnalysis(text, index, { fuzzy, showStrengths, includeCode, includeTrailing: isBulkEdit });
    if (spellIdleTimer) clearTimeout(spellIdleTimer);
    if (!isBulkEdit && text.length > 0 && !/\s$/.test(text)) {
      spellIdleTimer = setTimeout(() => {
        spellIdleTimer = null;
        get().reanalyze();
      }, 650);
    }
    try {
      localStorage.setItem("procab_v2_draft", text);
    } catch {
      // ignore
    }
    set({ prompt: text, undoStack, dismissed, report });
  },

  undo() {
    const stack = get().undoStack;
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1]!;
    const { index, fuzzy, showStrengths, includeCode } = get();
    set({
      prompt: prev,
      undoStack: stack.slice(0, -1),
      report: runAnalysis(prev, index, { fuzzy, showStrengths, includeCode, includeTrailing: true }),
      activeDiagId: null,
    });
    try {
      localStorage.setItem("procab_v2_draft", prev);
    } catch {
      // ignore
    }
    get().notify("Undid last change");
  },

  reanalyze() {
    const { prompt, index, fuzzy, showStrengths, includeCode } = get();
    set({ report: runAnalysis(prompt, index, { fuzzy, showStrengths, includeCode, includeTrailing: true }) });
  },

  setFilter: (filter) => set({ filter }),
  setActiveDiagId: (activeDiagId) => set({ activeDiagId }),

  dismissDiag(d) {
    const next = new Set(get().dismissed);
    next.add(dismissKey(d));
    set({
      dismissed: next,
      activeDiagId: get().activeDiagId === d.id ? null : get().activeDiagId,
    });
  },

  toggleOption(key) {
    const next = !get()[key];
    set({ [key]: next } as Pick<ProcabState, typeof key>);
    get().reanalyze();
  },

  setActiveTab: (activeTab) => set({ activeTab }),

  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),

  async saveOverlayConfig(cfg) {
    const saved = await procabBackend.setOverlayConfig(cfg);
    set({ overlayConfig: saved });
  },

  async toggleOverlay() {
    if (window.procabApi) {
      const visible = await procabBackend.toggleOverlay();
      set({ overlayConfig: { ...get().overlayConfig, enabled: visible } });
      get().notify(visible ? "Floating pill ON (always on top)" : "Floating pill hidden");
      return;
    }
    const previewUrl = `${window.location.pathname || "/"}?mode=overlay`;
    const popup = window.open(previewUrl, "procab-overlay-preview", "width=620,height=520");
    if (!popup) {
      get().notify("Popup blocked — visit ?mode=overlay");
    }
  },

  async restartWatcher() {
    const health = await procabBackend.restartWatcher();
    set({ watcherHealth: health });
    get().notify("Restarted live text-box watcher");
  },

  async resetOverlayPosition() {
    await procabBackend.resetOverlayPosition();
    get().notify("Reset floating orb to bottom-center");
  },

  notify(msg) {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => set({ toast: null }), 2200);
  },

  setAiMode: (aiMode) => set({ aiMode }),

  setContextProfile(patch) {
    const next: PromptContextProfile = { ...get().contextProfile, ...patch };
    set({ contextProfile: next });
    try {
      localStorage.setItem("procab_v2_context_profile", JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  },

  setDiffOpen: (diffOpen) => {
    if (!diffOpen) {
      activeStudioAbort?.abort();
      activeStudioAbort = null;
      void procabBackend.cancelAiRewrite();
    }
    set({ diffOpen, ...(diffOpen ? {} : { aiLoading: false }) });
  },

  cancelAiRewrite() {
    activeStudioAbort?.abort();
    activeStudioAbort = null;
    void procabBackend.cancelAiRewrite();
    set({ aiLoading: false, aiError: "AI rewrite cancelled." });
  },

  async runAiRewrite(mode) {
    const selectedMode = mode ?? get().aiMode;
    const { prompt, report, aiConfig, contextProfile } = get();
    if (!prompt.trim()) {
      get().notify("Type a prompt first");
      return;
    }
    activeStudioAbort?.abort();
    const controller = new AbortController();
    activeStudioAbort = controller;
    set({ aiLoading: true, aiStreamText: "", aiError: null, aiResult: null, aiMode: selectedMode, diffOpen: true });
    try {
      const result = await procabBackend.aiRewrite(
        prompt,
        selectedMode,
        report,
        aiConfig,
        controller.signal,
        (partial) => {
          if (!controller.signal.aborted && partial) {
            set({ aiStreamText: partial });
          }
        },
        contextProfile,
      );
      if (controller.signal.aborted) return;
      set({ aiResult: result, aiLoading: false, aiStreamText: "" });
      void get().saveSnapshot(result.rewritten);
    } catch (err) {
      if (controller.signal.aborted) return;
      set({
        aiLoading: false,
        aiStreamText: "",
        aiError: formatOverlayError(err),
      });
    } finally {
      if (activeStudioAbort === controller) activeStudioAbort = null;
    }
  },

  acceptAiRewrite() {
    const res = get().aiResult;
    if (!res) return;
    get().setPrompt(res.rewritten, { pushUndo: true, clearDismissed: true });
    set({ diffOpen: false, aiResult: null });
    get().notify(`Applied ${res.model} rewrite`);
  },

  async refreshOllama(url) {
    const target = url ?? get().aiConfig.ollamaUrl;
    const status = await procabBackend.ollamaStatus(target);
    set({ ollamaOnline: status.online, ollamaModels: status.models });
    if (status.online && status.models.length > 0) {
      const current = get().aiConfig;
      // Auto-upgrade when the saved model is missing or incompatible (e.g., slow reasoning model deepseek-r1).
      if (
        current.provider === "ollama" &&
        current.ollamaUrl === target &&
        (!status.models.includes(current.ollamaModel) || !isRewriteCapable(current.ollamaModel))
      ) {
        const preferred = chooseOllamaModel(current.ollamaModel, status.models);
        if (preferred && preferred !== current.ollamaModel) {
          const updated = { ...current, ollamaModel: preferred };
          set({ aiConfig: updated });
          void procabBackend.setAiConfig(updated).catch(() => undefined);
        }
      }
    }
  },

  async createLocalCoachModel(baseUrl, baseModel) {
    const res = await procabBackend.createLocalModel(baseUrl, baseModel);
    if (!res.ok) {
      get().notify(res.error || "Could not create procab-coach model");
      return false;
    }
    const updated = { ...get().aiConfig, provider: "ollama" as const, ollamaUrl: baseUrl, ollamaModel: res.model };
    set({ aiConfig: updated });
    await get().refreshOllama(baseUrl);
    get().notify(`Created & selected "${res.model}"!`);
    return true;
  },

  async saveAiConfig(cfg) {
    const saved = await procabBackend.setAiConfig(cfg);
    set({ aiConfig: saved });
    if (saved.provider === "ollama") {
      void get().refreshOllama(saved.ollamaUrl);
    }
    get().notify("Saved AI settings");
  },

  async addUserEntry(input) {
    const entry = await procabBackend.upsertEntry(input);
    getSpellChecker()?.addWords(collectVocabWords([entry]));
    const [entries, stats] = await Promise.all([procabBackend.listEntries(), procabBackend.getStats()]);
    const index = new VocabIndex(entries);
    set({ entries, index, stats });
    get().reanalyze();
    get().notify(`Saved "${entry.term}"`);
    return entry;
  },

  async deleteUserEntry(id) {
    await procabBackend.removeEntry(id);
    const [entries, stats] = await Promise.all([procabBackend.listEntries(), procabBackend.getStats()]);
    const index = new VocabIndex(entries);
    set({ entries, index, stats });
    get().reanalyze();
    get().notify("Deleted custom term");
  },

  async addSpellWord(word) {
    const clean = word.trim();
    if (!clean) return;
    addCustomSpellWords([clean]);
    const customSpellWords = await procabBackend.addSpellWord(clean);
    set({ customSpellWords });
    get().reanalyze();
    get().notify(`Added "${clean}" to personal dictionary`);
  },

  async removeSpellWord(word) {
    const customSpellWords = await procabBackend.removeSpellWord(word);
    set({ customSpellWords });
    get().notify(`Removed "${word}" from personal dictionary`);
  },

  async saveTemplate(input) {
    const saved = await procabBackend.upsertTemplate(input);
    const templates = await procabBackend.listTemplates();
    set({ templates });
    get().notify(`Saved template "${saved.title}"`);
    return saved;
  },

  async deleteTemplate(id) {
    await procabBackend.removeTemplate(id);
    const templates = await procabBackend.listTemplates();
    set({ templates });
    get().notify("Deleted custom template");
  },

  exportVocabularyJson() {
    const { entries, customSpellWords, templates } = get();
    const userEntries = entries.filter((e) => e.source === "user");
    const userTemplates = templates.filter((t) => t.source === "user");
    return JSON.stringify(
      {
        schema: "procab-pack-v1",
        exportedAt: new Date().toISOString(),
        entries: userEntries.map(({ source: _source, ...rest }) => rest),
        spellWords: customSpellWords,
        templates: userTemplates.map(({ source: _source, ...rest }) => rest),
      },
      null,
      2,
    );
  },

  async importVocabularyJson(rawJson) {
    const parsed = JSON.parse(rawJson) as unknown;
    const rawEntries = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && "entries" in parsed && Array.isArray((parsed as { entries: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];
    const rawWords =
      parsed && typeof parsed === "object" && "spellWords" in parsed && Array.isArray((parsed as { spellWords: unknown }).spellWords)
        ? (parsed as { spellWords: unknown[] }).spellWords
        : [];

    let entriesImported = 0;
    for (const item of rawEntries) {
      const check = NewVocabEntryInputSchema.safeParse(item);
      if (check.success) {
        await procabBackend.upsertEntry(check.data);
        entriesImported += 1;
      }
    }
    let wordsImported = 0;
    let customSpellWords = get().customSpellWords;
    for (const w of rawWords) {
      if (typeof w === "string" && w.trim()) {
        customSpellWords = await procabBackend.addSpellWord(w.trim());
        wordsImported += 1;
      }
    }
    addCustomSpellWords(customSpellWords);
    const [entries, stats] = await Promise.all([procabBackend.listEntries(), procabBackend.getStats()]);
    const index = new VocabIndex(entries);
    set({ entries, index, stats, customSpellWords });
    get().reanalyze();
    get().notify(`Imported ${entriesImported} terms & ${wordsImported} dictionary words`);
    return { entriesImported, wordsImported };
  },

  async saveSnapshot(rewritten) {
    const { prompt, report } = get();
    if (!prompt.trim()) return;
    await procabBackend.saveHistory({
      prompt,
      rewritten: rewritten ?? report.rewrittenPrompt,
      scoreOverall: report.scores.overall,
      taskLabel: report.taskLabel,
    });
    const [history, stats] = await Promise.all([procabBackend.listHistory(), procabBackend.getStats()]);
    set({ history, stats });
  },

  async clearHistory() {
    await procabBackend.clearHistory();
    const stats = await procabBackend.getStats();
    set({ history: [], stats });
    get().notify("History cleared");
  },
}));

export function getVisibleDiagnostics(state: Pick<ProcabState, "report" | "dismissed">): PromptDiagnostic[] {
  return state.report.diagnostics.filter((d) => !state.dismissed.has(dismissKey(d)));
}
