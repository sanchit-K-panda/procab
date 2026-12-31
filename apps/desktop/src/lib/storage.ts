import {
  AiConfigSchema,
  listOllamaModels,
  rewriteWithAi,
  SEED_VOCAB,
  slugify,
  VocabEntrySchema,
  type AiConfig,
  type AiRewriteResult,
  type AnalysisReport,
  type HistoryItem,
  type NewVocabEntryInput,
  type RewriteMode,
  type StoreStats,
  type VocabEntry,
} from "@procab/engine";
import type {
  FocusTextEvent,
  OverlayConfig,
  OverlayStage,
  OverlayStateEvent,
  ProcabDesktopApi,
} from "../../electron/preload";

export type { FocusTextEvent, OverlayConfig, OverlayStage, OverlayStateEvent };

declare global {
  interface Window {
    procabApi?: ProcabDesktopApi;
  }
}

const LS_USER_ENTRIES = "procab_v2_user_entries";
const LS_HISTORY = "procab_v2_history";
const LS_AI_CONFIG = "procab_v2_ai_config";
const LS_OVERLAY_CONFIG = "procab_v2_overlay_config";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in browser fallback mode.
  }
}

function getAllBrowserEntries(): VocabEntry[] {
  const userEntries = readJson<VocabEntry[]>(LS_USER_ENTRIES, []);
  const map = new Map<string, VocabEntry>();
  for (const e of SEED_VOCAB) map.set(e.id, e);
  for (const e of userEntries) map.set(e.id, e);
  return [...map.values()].sort(
    (a, b) => (a.source === b.source ? b.priority - a.priority : a.source === "user" ? -1 : 1),
  );
}

export const isElectronEnv = (): boolean => Boolean(window.procabApi?.isElectron);

export const procabBackend = {
  async listEntries(): Promise<VocabEntry[]> {
    if (window.procabApi) return window.procabApi.listEntries({ limit: 500 });
    return getAllBrowserEntries();
  },

  async upsertEntry(input: NewVocabEntryInput): Promise<VocabEntry> {
    if (window.procabApi) return window.procabApi.upsertEntry(input);
    const id = (input.id?.trim().toLowerCase() || `${input.domains[0] ?? "custom"}-${slugify(input.term)}`).slice(0, 80);
    const entry = VocabEntrySchema.parse({ ...input, id, source: "user" });
    const existing = readJson<VocabEntry[]>(LS_USER_ENTRIES, []).filter((e) => e.id !== entry.id);
    existing.unshift(entry);
    writeJson(LS_USER_ENTRIES, existing);
    return entry;
  },

  async removeEntry(id: string): Promise<boolean> {
    if (window.procabApi) return window.procabApi.removeEntry(id);
    const existing = readJson<VocabEntry[]>(LS_USER_ENTRIES, []);
    const next = existing.filter((e) => e.id !== id);
    writeJson(LS_USER_ENTRIES, next);
    return next.length < existing.length;
  },

  async getStats(): Promise<StoreStats> {
    if (window.procabApi) return window.procabApi.getStats();
    const all = getAllBrowserEntries();
    const history = readJson<HistoryItem[]>(LS_HISTORY, []);
    const domMap = new Map<string, number>();
    for (const e of all) {
      for (const d of e.domains) domMap.set(d, (domMap.get(d) ?? 0) + 1);
    }
    const domains = [...domMap.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([domain, count]) => ({ domain, count }));
    return {
      entries: all.length,
      seedEntries: all.filter((e) => e.source === "seed").length,
      userEntries: all.filter((e) => e.source === "user").length,
      triggers: all.reduce((s, e) => s + e.triggers.length, 0),
      historyCount: history.length,
      avgScore: history.length
        ? Math.round(history.reduce((s, h) => s + h.scoreOverall, 0) / history.length)
        : 0,
      domains,
    };
  },

  async listHistory(): Promise<HistoryItem[]> {
    if (window.procabApi) return window.procabApi.listHistory(60);
    return readJson<HistoryItem[]>(LS_HISTORY, []);
  },

  async saveHistory(item: {
    prompt: string;
    rewritten: string;
    scoreOverall: number;
    taskLabel: string;
  }): Promise<HistoryItem> {
    if (window.procabApi) return window.procabApi.saveHistory(item);
    const existing = readJson<HistoryItem[]>(LS_HISTORY, []);
    const next: HistoryItem = { id: Date.now(), ...item, createdAt: new Date().toISOString() };
    writeJson(LS_HISTORY, [next, ...existing].slice(0, 100));
    return next;
  },

  async clearHistory(): Promise<void> {
    if (window.procabApi) return window.procabApi.clearHistory();
    writeJson(LS_HISTORY, []);
  },

  async getAiConfig(): Promise<AiConfig> {
    if (window.procabApi) return window.procabApi.getAiConfig();
    return AiConfigSchema.parse(readJson<Partial<AiConfig>>(LS_AI_CONFIG, {}));
  },

  async setAiConfig(config: AiConfig): Promise<AiConfig> {
    if (window.procabApi) return window.procabApi.setAiConfig(config);
    const valid = AiConfigSchema.parse(config);
    writeJson(LS_AI_CONFIG, valid);
    return valid;
  },

  async ollamaStatus(baseUrl: string): Promise<{ online: boolean; models: string[]; error?: string }> {
    if (window.procabApi) return window.procabApi.ollamaStatus(baseUrl);
    // In browser preview, hit Vite proxy /ollama to avoid CORS errors.
    return listOllamaModels("/ollama");
  },

  async aiRewrite(
    prompt: string,
    mode: RewriteMode,
    report: AnalysisReport | null,
    config: AiConfig,
    signal?: AbortSignal,
  ): Promise<AiRewriteResult> {
    if (window.procabApi) return window.procabApi.aiRewrite({ prompt, mode, report });
    const browserConfig =
      config.provider === "ollama" ? { ...config, ollamaUrl: `${window.location.origin}/ollama` } : config;
    return rewriteWithAi(prompt, mode, browserConfig, report, signal);
  },

  async cancelAiRewrite(): Promise<void> {
    if (window.procabApi) return window.procabApi.cancelAiRewrite();
  },

  async getOverlayConfig(): Promise<OverlayConfig> {
    if (window.procabApi) return window.procabApi.getOverlayConfig();
    const raw = readJson<Partial<OverlayConfig>>(LS_OVERLAY_CONFIG, {});
    return {
      enabled: typeof raw.enabled === "boolean" ? raw.enabled : true,
      clipboardWatch: typeof raw.clipboardWatch === "boolean" ? raw.clipboardWatch : true,
      liveFocusWatch: typeof raw.liveFocusWatch === "boolean" ? raw.liveFocusWatch : true,
      promptOnly: typeof raw.promptOnly === "boolean" ? raw.promptOnly : true,
    };
  },

  async setOverlayConfig(config: OverlayConfig): Promise<OverlayConfig> {
    if (window.procabApi) return window.procabApi.setOverlayConfig(config);
    const valid: OverlayConfig = {
      enabled: Boolean(config.enabled),
      clipboardWatch: Boolean(config.clipboardWatch),
      liveFocusWatch: Boolean(config.liveFocusWatch),
      promptOnly: Boolean(config.promptOnly),
    };
    writeJson(LS_OVERLAY_CONFIG, valid);
    return valid;
  },

  async toggleOverlay(): Promise<boolean> {
    if (window.procabApi) return window.procabApi.toggleOverlay();
    return false;
  },

  async setOverlayExpanded(expanded: boolean): Promise<void> {
    if (window.procabApi) return window.procabApi.setOverlayExpanded(expanded);
  },

  async setOverlayStage(stage: OverlayStage): Promise<void> {
    if (window.procabApi) return window.procabApi.setOverlayStage(stage);
  },

  setOverlayClickThrough(ignore: boolean): void {
    window.procabApi?.setOverlayClickThrough(ignore);
  },

  async getLatestFocus(): Promise<FocusTextEvent | null> {
    if (window.procabApi) return window.procabApi.getLatestFocus();
    return null;
  },

  async openStudio(prompt?: string): Promise<void> {
    if (window.procabApi) return window.procabApi.openStudio(prompt);
    if (prompt !== undefined) {
      try {
        localStorage.setItem("procab_v2_draft", prompt);
      } catch {
        // Ignore storage errors.
      }
    }
    window.location.assign(window.location.pathname || "/");
  },

  async readClipboard(): Promise<string> {
    if (window.procabApi) return window.procabApi.readClipboard();
    try {
      return await navigator.clipboard.readText();
    } catch {
      return "";
    }
  },

  async copyAndHideOverlay(text: string): Promise<void> {
    if (window.procabApi) return window.procabApi.copyAndHideOverlay(text);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard permission errors in preview mode.
    }
  },

  async pasteBackOverlay(text: string): Promise<boolean> {
    if (window.procabApi) return window.procabApi.pasteBackOverlay(text);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard permission errors in preview mode.
    }
    return false;
  },

  async replaceInBox(text: string): Promise<boolean> {
    if (window.procabApi) return window.procabApi.replaceInBox(text);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard permission errors in preview mode.
    }
    return false;
  },
};
