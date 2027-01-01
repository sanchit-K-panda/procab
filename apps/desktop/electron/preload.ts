import { contextBridge, ipcRenderer } from "electron";
import type {
  AiConfig,
  AiRewriteResult,
  AnalysisReport,
  HistoryItem,
  NewPromptTemplateInput,
  NewVocabEntryInput,
  PromptContextProfile,
  PromptTemplate,
  RewriteMode,
  StoreStats,
  VocabEntry,
} from "@procab/engine";

export interface OverlayConfig {
  enabled: boolean;
  clipboardWatch: boolean;
  liveFocusWatch: boolean;
  promptOnly: boolean;
  codingAgentsOnly: boolean;
  allowedAgents: string[];
  autoLocalAi: boolean;
  launchAtLogin: boolean;
  hotkey: string;
  ignoredApps: string[];
}

export type OverlayStage = "orb" | "pill" | "card";

export type OverlayDockAlign = "left" | "center" | "right";

export interface OverlayStateEvent {
  expanded: boolean;
  stage: OverlayStage;
  config: OverlayConfig;
  hotkeyRegistered?: boolean;
  align?: OverlayDockAlign;
  boxActive?: boolean;
}

export type WatcherStatus = "idle" | "starting" | "running" | "restarting" | "stopped" | "failed";

export interface WatcherHealth {
  readonly status: WatcherStatus;
  readonly restartCount: number;
  readonly lastError: string | null;
  readonly lastReadyAt: string | null;
}

export interface FocusTextEvent {
  processName: string;
  surfaceLabel: string;
  fieldName: string;
  text: string;
  hwnd: number;
}

export interface ProcabDesktopApi {
  readonly isElectron: true;
  listEntries: (opts?: { query?: string; domain?: string; limit?: number }) => Promise<VocabEntry[]>;
  upsertEntry: (input: NewVocabEntryInput) => Promise<VocabEntry>;
  removeEntry: (id: string) => Promise<boolean>;
  getStats: () => Promise<StoreStats>;
  listHistory: (limit?: number) => Promise<HistoryItem[]>;
  saveHistory: (item: { prompt: string; rewritten: string; scoreOverall: number; taskLabel: string }) => Promise<HistoryItem>;
  clearHistory: () => Promise<void>;
  getAiConfig: () => Promise<AiConfig>;
  setAiConfig: (config: AiConfig) => Promise<AiConfig>;
  ollamaStatus: (baseUrl?: string) => Promise<{ online: boolean; models: string[]; error?: string }>;
  createLocalModel: (payload: { baseUrl?: string; baseModel: string }) => Promise<{ ok: boolean; model: string; error?: string }>;
  aiRewrite: (payload: {
    prompt: string;
    mode: RewriteMode;
    report: AnalysisReport | null;
    profile?: Partial<PromptContextProfile>;
    isAuto?: boolean;
  }) => Promise<AiRewriteResult>;
  cancelAiRewrite: () => Promise<void>;
  copyAndHide: (text: string) => Promise<void>;
  getOverlayConfig: () => Promise<OverlayConfig>;
  setOverlayConfig: (config: OverlayConfig) => Promise<OverlayConfig>;
  ignoreApp: (appName: string) => Promise<OverlayConfig>;
  listSpellWords: () => Promise<string[]>;
  addSpellWord: (word: string) => Promise<string[]>;
  removeSpellWord: (word: string) => Promise<string[]>;
  listTemplates: () => Promise<PromptTemplate[]>;
  upsertTemplate: (input: NewPromptTemplateInput) => Promise<PromptTemplate>;
  removeTemplate: (id: string) => Promise<boolean>;
  toggleOverlay: () => Promise<boolean>;
  setOverlayExpanded: (expanded: boolean) => Promise<void>;
  setOverlayStage: (stage: OverlayStage) => Promise<void>;
  setOverlayClickThrough: (ignore: boolean) => void;
  getLatestFocus: () => Promise<FocusTextEvent | null>;
  resetOverlayPosition: () => Promise<void>;
  getWatcherHealth: () => Promise<WatcherHealth>;
  restartWatcher: () => Promise<WatcherHealth>;
  getDiagnosticsSnapshot: () => Promise<string>;
  openStudio: (prompt?: string) => Promise<void>;
  readClipboard: () => Promise<string>;
  copyAndHideOverlay: (text: string) => Promise<void>;
  pasteBackOverlay: (text: string) => Promise<boolean>;
  replaceInBox: (text: string) => Promise<boolean>;
  applyInlineFix: (text: string) => Promise<boolean>;
  onClipboardPrompt: (cb: (text: string) => void) => () => void;
  onFocusPrompt: (cb: (ev: FocusTextEvent) => void) => () => void;
  onOverlayState: (cb: (state: OverlayStateEvent) => void) => () => void;
  onWatcherHealth: (cb: (health: WatcherHealth) => void) => () => void;
  onSpellWordsUpdated: (cb: (words: string[]) => void) => () => void;
  onAiStream: (cb: (partialText: string) => void) => () => void;
  onStudioPrompt: (cb: (text: string) => void) => () => void;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: ProcabDesktopApi = {
  isElectron: true,
  listEntries: (opts) => ipcRenderer.invoke("procab:entries:list", opts),
  upsertEntry: (input) => ipcRenderer.invoke("procab:entries:upsert", input),
  removeEntry: (id) => ipcRenderer.invoke("procab:entries:remove", id),
  getStats: () => ipcRenderer.invoke("procab:stats"),
  listHistory: (limit) => ipcRenderer.invoke("procab:history:list", limit),
  saveHistory: (item) => ipcRenderer.invoke("procab:history:save", item),
  clearHistory: () => ipcRenderer.invoke("procab:history:clear"),
  getAiConfig: () => ipcRenderer.invoke("procab:ai:getConfig"),
  setAiConfig: (config) => ipcRenderer.invoke("procab:ai:setConfig", config),
  ollamaStatus: (baseUrl) => ipcRenderer.invoke("procab:ai:ollamaStatus", baseUrl),
  createLocalModel: (payload) => ipcRenderer.invoke("procab:ai:createLocalModel", payload),
  aiRewrite: (payload) => ipcRenderer.invoke("procab:ai:rewrite", payload),
  cancelAiRewrite: () => ipcRenderer.invoke("procab:ai:cancel"),
  copyAndHide: (text) => ipcRenderer.invoke("procab:window:copyAndHide", text),

  getOverlayConfig: () => ipcRenderer.invoke("procab:overlay:getConfig"),
  setOverlayConfig: (config) => ipcRenderer.invoke("procab:overlay:setConfig", config),
  ignoreApp: (appName) => ipcRenderer.invoke("procab:overlay:ignoreApp", appName),
  listSpellWords: () => ipcRenderer.invoke("procab:spell:listWords"),
  addSpellWord: (word) => ipcRenderer.invoke("procab:spell:addWord", word),
  removeSpellWord: (word) => ipcRenderer.invoke("procab:spell:removeWord", word),
  listTemplates: () => ipcRenderer.invoke("procab:templates:list"),
  upsertTemplate: (input) => ipcRenderer.invoke("procab:templates:upsert", input),
  removeTemplate: (id) => ipcRenderer.invoke("procab:templates:remove", id),
  toggleOverlay: () => ipcRenderer.invoke("procab:overlay:toggle"),
  setOverlayExpanded: (expanded) => ipcRenderer.invoke("procab:overlay:setExpanded", expanded),
  setOverlayStage: (stage) => ipcRenderer.invoke("procab:overlay:setStage", stage),
  setOverlayClickThrough: (ignore) => ipcRenderer.send("procab:overlay:setClickThrough", ignore),
  getLatestFocus: () => ipcRenderer.invoke("procab:overlay:getFocus"),
  resetOverlayPosition: () => ipcRenderer.invoke("procab:overlay:resetPosition"),
  getWatcherHealth: () => ipcRenderer.invoke("procab:watcher:getHealth"),
  restartWatcher: () => ipcRenderer.invoke("procab:watcher:restart"),
  getDiagnosticsSnapshot: () => ipcRenderer.invoke("procab:diagnostics:snapshot"),
  openStudio: (prompt) => ipcRenderer.invoke("procab:overlay:openStudio", prompt),
  readClipboard: () => ipcRenderer.invoke("procab:clipboard:read"),
  copyAndHideOverlay: (text) => ipcRenderer.invoke("procab:overlay:copyAndHide", text),
  pasteBackOverlay: (text) => ipcRenderer.invoke("procab:overlay:pasteBack", text),
  replaceInBox: (text) => ipcRenderer.invoke("procab:overlay:replaceInBox", text),
  applyInlineFix: (text) => ipcRenderer.invoke("procab:overlay:applyInlineFix", text),
  onClipboardPrompt: (cb) => subscribe<string>("procab:clipboard:changed", cb),
  onFocusPrompt: (cb) => subscribe<FocusTextEvent>("procab:focus:changed", cb),
  onOverlayState: (cb) => subscribe<OverlayStateEvent>("procab:overlay:state", cb),
  onWatcherHealth: (cb) => subscribe<WatcherHealth>("procab:watcher:health", cb),
  onSpellWordsUpdated: (cb) => subscribe<string[]>("procab:spell:updated", cb),
  onAiStream: (cb) => subscribe<string>("procab:ai:stream", cb),
  onStudioPrompt: (cb) => subscribe<string>("procab:studio:loadPrompt", cb),
};

contextBridge.exposeInMainWorld("procabApi", api);
