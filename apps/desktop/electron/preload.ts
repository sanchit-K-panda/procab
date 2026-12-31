import { contextBridge, ipcRenderer } from "electron";
import type {
  AiConfig,
  AiRewriteResult,
  AnalysisReport,
  HistoryItem,
  NewVocabEntryInput,
  RewriteMode,
  StoreStats,
  VocabEntry,
} from "@procab/engine";

export interface OverlayConfig {
  enabled: boolean;
  clipboardWatch: boolean;
  liveFocusWatch: boolean;
  promptOnly: boolean;
}

export type OverlayStage = "orb" | "pill" | "card";

export interface OverlayStateEvent {
  expanded: boolean;
  stage: OverlayStage;
  config: OverlayConfig;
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
  aiRewrite: (payload: {
    prompt: string;
    mode: RewriteMode;
    report: AnalysisReport | null;
  }) => Promise<AiRewriteResult>;
  cancelAiRewrite: () => Promise<void>;
  copyAndHide: (text: string) => Promise<void>;
  getOverlayConfig: () => Promise<OverlayConfig>;
  setOverlayConfig: (config: OverlayConfig) => Promise<OverlayConfig>;
  toggleOverlay: () => Promise<boolean>;
  setOverlayExpanded: (expanded: boolean) => Promise<void>;
  setOverlayStage: (stage: OverlayStage) => Promise<void>;
  setOverlayClickThrough: (ignore: boolean) => void;
  getLatestFocus: () => Promise<FocusTextEvent | null>;
  openStudio: (prompt?: string) => Promise<void>;
  readClipboard: () => Promise<string>;
  copyAndHideOverlay: (text: string) => Promise<void>;
  pasteBackOverlay: (text: string) => Promise<boolean>;
  replaceInBox: (text: string) => Promise<boolean>;
  onClipboardPrompt: (cb: (text: string) => void) => () => void;
  onFocusPrompt: (cb: (ev: FocusTextEvent) => void) => () => void;
  onOverlayState: (cb: (state: OverlayStateEvent) => void) => () => void;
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
  aiRewrite: (payload) => ipcRenderer.invoke("procab:ai:rewrite", payload),
  cancelAiRewrite: () => ipcRenderer.invoke("procab:ai:cancel"),
  copyAndHide: (text) => ipcRenderer.invoke("procab:window:copyAndHide", text),

  getOverlayConfig: () => ipcRenderer.invoke("procab:overlay:getConfig"),
  setOverlayConfig: (config) => ipcRenderer.invoke("procab:overlay:setConfig", config),
  toggleOverlay: () => ipcRenderer.invoke("procab:overlay:toggle"),
  setOverlayExpanded: (expanded) => ipcRenderer.invoke("procab:overlay:setExpanded", expanded),
  setOverlayStage: (stage) => ipcRenderer.invoke("procab:overlay:setStage", stage),
  setOverlayClickThrough: (ignore) => ipcRenderer.send("procab:overlay:setClickThrough", ignore),
  getLatestFocus: () => ipcRenderer.invoke("procab:overlay:getFocus"),
  openStudio: (prompt) => ipcRenderer.invoke("procab:overlay:openStudio", prompt),
  readClipboard: () => ipcRenderer.invoke("procab:clipboard:read"),
  copyAndHideOverlay: (text) => ipcRenderer.invoke("procab:overlay:copyAndHide", text),
  pasteBackOverlay: (text) => ipcRenderer.invoke("procab:overlay:pasteBack", text),
  replaceInBox: (text) => ipcRenderer.invoke("procab:overlay:replaceInBox", text),
  onClipboardPrompt: (cb) => subscribe<string>("procab:clipboard:changed", cb),
  onFocusPrompt: (cb) => subscribe<FocusTextEvent>("procab:focus:changed", cb),
  onOverlayState: (cb) => subscribe<OverlayStateEvent>("procab:overlay:state", cb),
  onStudioPrompt: (cb) => subscribe<string>("procab:studio:loadPrompt", cb),
};

contextBridge.exposeInMainWorld("procabApi", api);
