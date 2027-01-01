import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  screen,
  Tray,
} from "electron";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { z } from "zod";
import {
  AiConfigSchema,
  chooseOllamaModel,
  createProcabOllamaModel,
  formatSurfaceLabel,
  isCodingAgentSurface,
  isIgnoredFieldMeta,
  isPlaceholderEcho,
  listOllamaModels,
  looksLikePrompt,
  looksLikeScreenDump,
  NewPromptTemplateInputSchema,
  NewVocabEntryInputSchema,
  rewriteWithAi,
  warmOllamaModel,
  type AnalysisReport,
  type PromptContextProfile,
  type RewriteMode,
} from "@procab/engine";
import { DEFAULT_HOTKEY, DesktopDb, type OverlayConfig } from "./db";
import { DesktopLogger } from "./logger";
import { createSafeStorageCipher } from "./secrets";
import {
  computeWatcherRestartDelay,
  createInitialWatcherHealth,
  type WatcherHealth,
} from "./watcherSupervisor";
import {
  clampOverlayPosition,
  computeAnchoredOverlayPosition,
  computeStudioWindowBounds,
  readNativeWindowHandle,
  type OverlayDockAlign,
  type TargetRect,
} from "./windowBounds";

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let db: DesktopDb | null = null;
let logger: DesktopLogger | null = null;
let isQuitting = false;

type OverlayStage = "orb" | "pill" | "card";

let overlayStage: OverlayStage = "orb";
let overlayExpanded = false;
let overlayAlign: OverlayDockAlign = "center";
let overlayBoxActive = false;
let overlayBlurTimer: ReturnType<typeof setTimeout> | null = null;
let hotkeyRegistered = true;
let overlayConfig: OverlayConfig = {
  enabled: true,
  clipboardWatch: true,
  liveFocusWatch: true,
  promptOnly: true,
  codingAgentsOnly: true,
  allowedAgents: [],
  autoLocalAi: true,
  launchAtLogin: false,
  hotkey: DEFAULT_HOTKEY,
  ignoredApps: [],
};
let clipboardTimer: ReturnType<typeof setInterval> | null = null;
let lastClipboardText = "";
let activeAiAbort: AbortController | null = null;
let uiaProc: ChildProcess | null = null;
let uiaStdoutBuffer = "";
let uiaStderrTail = "";
let uiaCmdSeq = 0;
let uiaIntentionallyStopped = false;
let watcherHealth: WatcherHealth = createInitialWatcherHealth();
let watcherRestartTimer: ReturnType<typeof setTimeout> | null = null;
let watcherHealthyTimer: ReturnType<typeof setTimeout> | null = null;
let overlayMoveSaveTimer: ReturnType<typeof setTimeout> | null = null;
const uiaPendingCmds = new Map<number, (ok: boolean) => void>();
let lastFocusTarget: {
  hwnd: number;
  pid: number;
  processName: string;
  surfaceLabel: string;
  fieldName: string;
  text: string;
  rect: TargetRect | null;
} | null = null;

// All three overlay stages (orb, pill, card) share ONE fixed transparent HWND size so
// orb <-> pill <-> card NEVER triggers a Windows DWM layered-window resize hitch or jump.
const OVERLAY_WIDTH = 636;
const OVERLAY_HEIGHT = 548;
const BOTTOM_MARGIN = 14;
const MAX_CLIPBOARD_LEN = 20_000;

function sendUiaFireAndForget(payload: Record<string, unknown>): void {
  if (!uiaProc || uiaProc.killed || !uiaProc.stdin || uiaProc.stdin.destroyed) return;
  try {
    uiaProc.stdin.write(`${JSON.stringify(payload)}\n`);
  } catch {
    // Ignore broken pipe while watcher restarts or quits.
  }
}

function syncIgnoredHwnds(): void {
  const hwnds: number[] = [];
  for (const win of [mainWindow, overlayWindow]) {
    if (!win || win.isDestroyed()) continue;
    try {
      const h = readNativeWindowHandle(win.getNativeWindowHandle());
      if (h > 0) hwnds.push(h);
    } catch {
      // Ignore handle read errors on closing windows.
    }
  }
  sendUiaFireAndForget({ cmd: "ignore_hwnds", hwnds });
}

function requestUiaResync(): void {
  sendUiaFireAndForget({ cmd: "resync" });
}

function resolveUnpackedPath(filePath: string): string {
  return filePath.includes("app.asar")
    ? filePath.replace("app.asar", "app.asar.unpacked")
    : filePath;
}

// Native PNG/ICO icons (Electron nativeImage does NOT decode svg+xml data URLs on Windows).
function loadAppIcon() {
  const file = process.platform === "win32" ? "icon.ico" : "icon.png";
  const icoPath = resolveUnpackedPath(path.join(__dirname, "assets", file));
  const pngPath = resolveUnpackedPath(path.join(__dirname, "assets", "icon.png"));
  const primary = nativeImage.createFromPath(icoPath);
  return primary.isEmpty() ? nativeImage.createFromPath(pngPath) : primary;
}

function loadTrayIcon() {
  const trayPath = resolveUnpackedPath(path.join(__dirname, "assets", "tray.png"));
  const trayImg = nativeImage.createFromPath(trayPath);
  if (!trayImg.isEmpty()) return trayImg.resize({ width: 16, height: 16 });
  return loadAppIcon().resize({ width: 16, height: 16 });
}

function clampOverlayBounds(centerX: number, bottomY: number, width: number, height: number) {
  const workArea = screen.getDisplayNearestPoint({ x: Math.round(centerX), y: Math.round(bottomY) }).workArea;
  const x = Math.round(Math.max(workArea.x + 6, Math.min(workArea.x + workArea.width - width - 6, centerX - width / 2)));
  const y = Math.round(Math.max(workArea.y + 6, Math.min(workArea.y + workArea.height - height - 6, bottomY - height)));
  return { x, y, width, height };
}

function getDefaultOverlayAnchor(): { centerX: number; bottomY: number } {
  const workArea = screen.getPrimaryDisplay().workArea;
  return {
    centerX: workArea.x + workArea.width / 2,
    bottomY: workArea.y + workArea.height - BOTTOM_MARGIN,
  };
}

function emitOverlayState(includeOverlay = true): void {
  const payload = {
    expanded: overlayExpanded,
    stage: overlayStage,
    config: overlayConfig,
    hotkeyRegistered,
    align: overlayAlign,
    boxActive: overlayBoxActive,
  };
  if (includeOverlay) {
    overlayWindow?.webContents.send("procab:overlay:state", payload);
  }
  mainWindow?.webContents.send("procab:overlay:state", payload);
}

function anchorOverlayToRect(rawRect: TargetRect | null): void {
  if (!rawRect || rawRect.width <= 0 || rawRect.height <= 0) return;
  if (!overlayWindow || overlayWindow.isDestroyed() || overlayStage === "card") return;
  try {
    const dip = screen.screenToDipRect(overlayWindow, {
      x: Math.round(rawRect.x),
      y: Math.round(rawRect.y),
      width: Math.round(rawRect.width),
      height: Math.round(rawRect.height),
    });
    const workArea = screen.getDisplayNearestPoint({
      x: Math.round(dip.x + dip.width / 2),
      y: Math.round(dip.y + dip.height / 2),
    }).workArea;
    const pos = computeAnchoredOverlayPosition(
      { x: dip.x, y: dip.y, width: dip.width, height: dip.height },
      OVERLAY_WIDTH,
      OVERLAY_HEIGHT,
      workArea,
    );
    const cur = overlayWindow.getBounds();
    if (Math.abs(cur.x - pos.x) > 4 || Math.abs(cur.y - pos.y) > 4) {
      overlayWindow.setPosition(pos.x, pos.y, false);
    }
    if (overlayAlign !== pos.align) {
      overlayAlign = pos.align;
      emitOverlayState(true);
    }
  } catch {
    // Ignore transient display conversion issues.
  }
}

function registerOverlayHotkey(accelerator: string): boolean {
  globalShortcut.unregisterAll();
  const target = accelerator.trim() || DEFAULT_HOTKEY;
  try {
    const ok = globalShortcut.register(target, () => {
      if (overlayWindow && overlayExpanded && overlayWindow.isFocused()) {
        setOverlayExpanded(false);
      } else {
        summonOverlayExpanded();
      }
    });
    hotkeyRegistered = ok;
    if (!ok) {
      logger?.warn("hotkey", "Could not register global shortcut", { accelerator: target });
    }
    return ok;
  } catch (err) {
    hotkeyRegistered = false;
    logger?.warn("hotkey", "Invalid global shortcut", {
      accelerator: target,
      message: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

function applyLaunchAtLogin(openAtLogin: boolean): void {
  if (process.platform !== "win32" && process.platform !== "darwin") return;
  try {
    app.setLoginItemSettings({ openAtLogin });
  } catch (err) {
    logger?.warn("boot", "Could not update launch-at-login setting", {
      openAtLogin,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

function isAppIgnored(processName: string, surfaceLabel: string, ignoredApps: readonly string[]): boolean {
  if (ignoredApps.length === 0) return false;
  const procLower = processName.trim().toLowerCase().replace(/\.exe$/i, "");
  const labelLower = surfaceLabel.trim().toLowerCase();
  return ignoredApps.some((item) => {
    const norm = item.trim().toLowerCase().replace(/\.exe$/i, "");
    if (!norm) return false;
    return procLower === norm || labelLower === norm || procLower.includes(norm);
  });
}

function setWatcherHealth(next: WatcherHealth): void {
  watcherHealth = next;
  mainWindow?.webContents.send("procab:watcher:health", watcherHealth);
  overlayWindow?.webContents.send("procab:watcher:health", watcherHealth);
}

function resetOverlayPosition(): void {
  db?.setOverlayPosition(null);
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const anchor = getDefaultOverlayAnchor();
  const bounds = clampOverlayBounds(anchor.centerX, anchor.bottomY, OVERLAY_WIDTH, OVERLAY_HEIGHT);
  overlayWindow.setPosition(bounds.x, bounds.y, false);
}

function reclampWindowsToDisplays(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    const cur = overlayWindow.getBounds();
    const workArea = screen.getDisplayNearestPoint({
      x: Math.round(cur.x + cur.width / 2),
      y: Math.round(cur.y + cur.height - 20),
    }).workArea;
    const clamped = clampOverlayPosition(cur.x, cur.y, cur.width, cur.height, workArea);
    if (clamped.moved) {
      overlayWindow.setPosition(clamped.x, clamped.y, false);
      db?.setOverlayPosition({ x: clamped.x, y: clamped.y });
    }
  }
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized() && !mainWindow.isMaximized()) {
    const cur = mainWindow.getBounds();
    const workArea = screen.getDisplayNearestPoint({
      x: Math.round(cur.x + cur.width / 2),
      y: Math.round(cur.y + cur.height / 2),
    }).workArea;
    const clamped = clampOverlayPosition(cur.x, cur.y, cur.width, cur.height, workArea, 12);
    if (clamped.moved) {
      mainWindow.setPosition(clamped.x, clamped.y, false);
    }
  }
}

function updateTrayMenu(): void {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Procab Studio", click: () => showStudio() },
      {
        label: overlayConfig.enabled ? "Hide Floating Pill" : "Show Floating Pill",
        click: () => {
          toggleOverlayVisibility();
        },
      },
      {
        label: "Expand Quick Editor (Ctrl+Shift+Space)",
        click: () => summonOverlayExpanded(),
      },
      {
        label: "Reset Floating Orb Position",
        click: () => resetOverlayPosition(),
      },
      {
        label: "Live Text-Box Watch (All Apps & Web)",
        type: "checkbox",
        checked: overlayConfig.liveFocusWatch,
        click: (menuItem) => {
          applyOverlayConfig({ ...overlayConfig, liveFocusWatch: menuItem.checked });
        },
      },
      {
        label: "Prompt-Only Filter",
        type: "checkbox",
        checked: overlayConfig.promptOnly,
        click: (menuItem) => {
          applyOverlayConfig({ ...overlayConfig, promptOnly: menuItem.checked });
        },
      },
      {
        label: "Auto-Watch Clipboard",
        type: "checkbox",
        checked: overlayConfig.clipboardWatch,
        click: (menuItem) => {
          applyOverlayConfig({ ...overlayConfig, clipboardWatch: menuItem.checked });
        },
      },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function hideOverlayDockForStudio(): void {
  if (overlayBlurTimer) {
    clearTimeout(overlayBlurTimer);
    overlayBlurTimer = null;
  }
  if (overlayBoxActive || overlayExpanded || overlayStage !== "orb") {
    overlayBoxActive = false;
    overlayExpanded = false;
    overlayStage = "orb";
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    }
    emitOverlayState(true);
  }
}

function createMainWindow(): BrowserWindow {
  const icon = loadAppIcon();
  const { bounds, minWidth, minHeight } = computeStudioWindowBounds(screen.getPrimaryDisplay().workArea);
  const win = new BrowserWindow({
    ...bounds,
    minWidth,
    minHeight,
    fullscreen: false,
    show: false,
    backgroundColor: "#F4F1EA",
    title: "Procab Studio",
    icon,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#FFFFFF",
      symbolColor: "#0D0D0D",
      height: 46,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.PROCAB_DEV_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  win.once("ready-to-show", () => {
    if (win.isFullScreen()) win.setFullScreen(false);
    if (win.isMaximized()) win.unmaximize();
    win.show();
    win.focus();
  });

  win.on("focus", () => {
    hideOverlayDockForStudio();
  });
  win.on("close", (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on("closed", () => {
    mainWindow = null;
    syncIgnoredHwnds();
  });

  syncIgnoredHwnds();
  return win;
}

function createOverlayWindow(): BrowserWindow {
  const anchor = getDefaultOverlayAnchor();
  const bounds = clampOverlayBounds(anchor.centerX, anchor.bottomY, OVERLAY_WIDTH, OVERLAY_HEIGHT);
  const win = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    show: false,
    icon: loadAppIcon(),
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  const devUrl = process.env.PROCAB_DEV_URL;
  if (devUrl) {
    const sep = devUrl.includes("?") ? "&" : "?";
    void win.loadURL(`${devUrl}${sep}mode=overlay`);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"), {
      query: { mode: "overlay" },
    });
  }

  win.once("ready-to-show", () => {
    syncIgnoredHwnds();
    if (overlayStage !== "card") {
      win.setIgnoreMouseEvents(true, { forward: true });
    }
    if (overlayConfig.enabled && !isQuitting) {
      win.showInactive();
    }
    emitOverlayState();
    requestUiaResync();
  });

  win.on("moved", () => {
    if (overlayMoveSaveTimer) clearTimeout(overlayMoveSaveTimer);
    overlayMoveSaveTimer = setTimeout(() => {
      overlayMoveSaveTimer = null;
      if (!overlayWindow || overlayWindow.isDestroyed()) return;
      const b = overlayWindow.getBounds();
      db?.setOverlayPosition({ x: b.x, y: b.y });
    }, 350);
  });

  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    overlayWindow = null;
    syncIgnoredHwnds();
  });

  syncIgnoredHwnds();
  return win;
}

function setOverlayStage(stage: OverlayStage, fromRenderer = false): void {
  const prevStage = overlayStage;
  const wasVisible = overlayWindow?.isVisible() ?? false;
  const shouldBeVisible = overlayConfig.enabled || stage === "card";
  if (prevStage === stage && wasVisible === shouldBeVisible) {
    return;
  }
  overlayStage = stage;
  overlayExpanded = stage === "card";
  if (!overlayWindow) {
    overlayWindow = createOverlayWindow();
  }
  if (stage === "card") {
    const cur = overlayWindow.getBounds();
    const workArea = screen.getDisplayNearestPoint({
      x: Math.round(cur.x + cur.width / 2),
      y: Math.round(cur.y + cur.height - 20),
    }).workArea;
    const clamped = clampOverlayPosition(cur.x, cur.y, cur.width, cur.height, workArea);
    if (clamped.moved) {
      overlayWindow.setPosition(clamped.x, clamped.y, false);
    }
    overlayWindow.setIgnoreMouseEvents(false);
    if (!wasVisible) overlayWindow.setAlwaysOnTop(true, "screen-saver");
    overlayWindow.show();
    overlayWindow.focus();
  } else if (overlayConfig.enabled) {
    if (prevStage === "card") {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      if (overlayWindow.isFocused()) {
        overlayWindow.blur();
      }
      requestUiaResync();
    }
    if (!wasVisible) {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      overlayWindow.setAlwaysOnTop(true, "screen-saver");
      overlayWindow.showInactive();
    }
  } else {
    overlayWindow.hide();
  }
  emitOverlayState(!fromRenderer);
}

function setOverlayExpanded(expanded: boolean): void {
  setOverlayStage(expanded ? "card" : "orb");
}

function summonOverlayExpanded(): void {
  const clip = clipboard.readText();
  if (clip.trim() && clip.length <= MAX_CLIPBOARD_LEN && clip !== lastClipboardText) {
    lastClipboardText = clip;
    overlayWindow?.webContents.send("procab:clipboard:changed", clip);
  }
  if (!overlayWindow) {
    overlayWindow = createOverlayWindow();
  }
  setOverlayExpanded(true);
}

function toggleOverlayVisibility(): boolean {
  const nextEnabled = !overlayConfig.enabled;
  applyOverlayConfig({ ...overlayConfig, enabled: nextEnabled });
  return nextEnabled;
}

function applyOverlayConfig(next: OverlayConfig): void {
  const prevWatch = overlayConfig.liveFocusWatch;
  const prevHotkey = overlayConfig.hotkey;
  const prevLogin = overlayConfig.launchAtLogin;
  overlayConfig = db ? db.setOverlayConfig(next) : next;
  if (!overlayWindow) {
    overlayWindow = createOverlayWindow();
  }
  if (overlayConfig.enabled) {
    if (!overlayWindow.isVisible()) {
      overlayWindow.showInactive();
    }
  } else if (!overlayExpanded) {
    overlayWindow.hide();
  }
  if (overlayConfig.liveFocusWatch !== prevWatch) {
    if (overlayConfig.liveFocusWatch) startUiaWatcher(true);
    else stopUiaWatcher(true);
  }
  if (overlayConfig.hotkey !== prevHotkey) {
    registerOverlayHotkey(overlayConfig.hotkey);
  }
  if (overlayConfig.launchAtLogin !== prevLogin) {
    applyLaunchAtLogin(overlayConfig.launchAtLogin);
  }
  emitOverlayState();
  updateTrayMenu();
}

function stopUiaWatcher(intentional = true): void {
  if (intentional) {
    uiaIntentionallyStopped = true;
  }
  if (watcherRestartTimer) {
    clearTimeout(watcherRestartTimer);
    watcherRestartTimer = null;
  }
  if (watcherHealthyTimer) {
    clearTimeout(watcherHealthyTimer);
    watcherHealthyTimer = null;
  }
  if (uiaProc) {
    try {
      uiaProc.kill();
    } catch {
      // Ignore kill errors on already-exited helper.
    }
    uiaProc = null;
  }
  uiaStdoutBuffer = "";
  uiaStderrTail = "";
  for (const [, resolve] of uiaPendingCmds) resolve(false);
  uiaPendingCmds.clear();
  if (intentional) {
    setWatcherHealth({
      ...watcherHealth,
      status: "stopped",
      lastError: null,
    });
  }
}

function scheduleWatcherRestart(reason: string): void {
  if (uiaIntentionallyStopped || isQuitting || !overlayConfig.liveFocusWatch) return;
  const nextCount = watcherHealth.restartCount + 1;
  const delayMs = computeWatcherRestartDelay(nextCount);
  if (delayMs === null) {
    logger?.error("uia-watcher", "Max restarts reached; live watcher paused until manual restart", {
      restartCount: nextCount,
      reason,
    });
    setWatcherHealth({
      ...watcherHealth,
      status: "failed",
      restartCount: nextCount,
      lastError: reason,
    });
    return;
  }
  logger?.warn("uia-watcher", "Watcher exited unexpectedly; scheduling backoff restart", {
    restartCount: nextCount,
    delayMs,
    reason,
  });
  setWatcherHealth({
    ...watcherHealth,
    status: "restarting",
    restartCount: nextCount,
    lastError: reason,
  });
  if (watcherRestartTimer) clearTimeout(watcherRestartTimer);
  watcherRestartTimer = setTimeout(() => {
    watcherRestartTimer = null;
    startUiaWatcher();
  }, delayMs);
}

function startUiaWatcher(resetFailures = false): void {
  if (process.platform !== "win32" || !overlayConfig.liveFocusWatch) return;
  if (uiaProc) return;
  uiaIntentionallyStopped = false;
  if (watcherRestartTimer) {
    clearTimeout(watcherRestartTimer);
    watcherRestartTimer = null;
  }
  if (resetFailures) {
    setWatcherHealth({
      status: "starting",
      restartCount: 0,
      lastError: null,
      lastReadyAt: watcherHealth.lastReadyAt,
    });
  } else {
    setWatcherHealth({ ...watcherHealth, status: "starting" });
  }
  const scriptPath = resolveUnpackedPath(path.join(__dirname, "uia-watcher.ps1"));
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-WindowStyle",
      "Hidden",
      "-File",
      scriptPath,
      "-IgnorePid",
      String(process.pid),
      "-IntervalMs",
      "220",
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  uiaProc = child;
  uiaStderrTail = "";

  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    uiaStderrTail = (uiaStderrTail + chunk).slice(-600);
  });

  child.on("error", (err) => {
    if (uiaProc !== child) return;
    uiaProc = null;
    scheduleWatcherRestart(err.message || "Spawn error");
  });

  child.stdout?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    uiaStdoutBuffer += chunk;
    let newlineIdx: number;
    while ((newlineIdx = uiaStdoutBuffer.indexOf("\n")) !== -1) {
      const line = uiaStdoutBuffer.slice(0, newlineIdx).trim();
      uiaStdoutBuffer = uiaStdoutBuffer.slice(newlineIdx + 1);
      if (!line || !line.startsWith("{")) continue;
      try {
        const raw = JSON.parse(line) as {
          type?: string;
          id?: number;
          ok?: boolean;
          pid?: number;
          hwnd?: number;
          processName?: string;
          windowTitle?: string;
          urlHost?: string;
          fieldName?: string;
          text?: string;
          rect?: { x?: number; y?: number; w?: number; h?: number };
        };
        if (raw.type === "ready") {
          syncIgnoredHwnds();
          setWatcherHealth({
            ...watcherHealth,
            status: "running",
            lastError: null,
            lastReadyAt: new Date().toISOString(),
          });
          if (watcherHealthyTimer) clearTimeout(watcherHealthyTimer);
          watcherHealthyTimer = setTimeout(() => {
            watcherHealthyTimer = null;
            if (watcherHealth.status === "running" && watcherHealth.restartCount > 0) {
              setWatcherHealth({ ...watcherHealth, restartCount: 0 });
            }
          }, 15_000);
          continue;
        }
        if (raw.type === "cmd_done" && typeof raw.id === "number") {
          const resolve = uiaPendingCmds.get(raw.id);
          if (resolve) {
            uiaPendingCmds.delete(raw.id);
            resolve(Boolean(raw.ok));
          }
          continue;
        }
        if (raw.type === "focus_blur") {
          if (overlayStage === "card") continue;
          if (overlayBlurTimer) clearTimeout(overlayBlurTimer);
          overlayBlurTimer = setTimeout(() => {
            overlayBlurTimer = null;
            if (overlayStage === "card") return;
            if (overlayBoxActive) {
              overlayBoxActive = false;
              emitOverlayState(true);
            }
          }, 550);
          continue;
        }
        // Never overwrite or steal cursor while the user has the Quick-Fix Card open!
        if (overlayStage === "card") continue;
        if (raw.type !== "focus_text" || typeof raw.text !== "string") continue;
        const processName = raw.processName ?? "";
        const windowTitle = raw.windowTitle ?? "";
        const urlHost = raw.urlHost ?? "";
        const fieldName = raw.fieldName ?? "";
        const meta = { processName, fieldName, windowTitle, urlHost };
        if (isIgnoredFieldMeta(meta)) continue;
        const surfaceLabel = formatSurfaceLabel(processName, windowTitle, urlHost);
        if (isAppIgnored(processName, surfaceLabel, overlayConfig.ignoredApps)) continue;
        const hwnd = typeof raw.hwnd === "number" ? raw.hwnd : 0;
        const pid = typeof raw.pid === "number" ? raw.pid : 0;
        const rect: TargetRect | null =
          raw.rect &&
          typeof raw.rect.x === "number" &&
          typeof raw.rect.y === "number" &&
          typeof raw.rect.w === "number" &&
          typeof raw.rect.h === "number" &&
          raw.rect.w > 0 &&
          raw.rect.h > 0
            ? { x: raw.rect.x, y: raw.rect.y, width: raw.rect.w, height: raw.rect.h }
            : null;
        const isAiSurface = isCodingAgentSurface(meta, overlayConfig.allowedAgents);
        if (overlayConfig.codingAgentsOnly && !isAiSurface) {
          lastFocusTarget = null;
          if (overlayBoxActive) {
            overlayBoxActive = false;
            emitOverlayState(true);
          }
          overlayWindow?.webContents.send("procab:focus:changed", {
            processName,
            surfaceLabel,
            fieldName,
            text: "",
            hwnd: 0,
            rect: null,
          });
          continue;
        }
        const normalizedText = isPlaceholderEcho(raw.text, fieldName) ? "" : raw.text;

        if (!normalizedText.trim()) {
          if (hwnd > 0 && isAiSurface) {
            if (overlayBlurTimer) {
              clearTimeout(overlayBlurTimer);
              overlayBlurTimer = null;
            }
            overlayBoxActive = true;
            lastFocusTarget = { hwnd, pid, processName, surfaceLabel, fieldName, text: "", rect };
            anchorOverlayToRect(rect);
            emitOverlayState(true);
          }
          overlayWindow?.webContents.send("procab:focus:changed", {
            processName,
            surfaceLabel,
            fieldName,
            text: "",
            hwnd: isAiSurface ? hwnd : 0,
            rect,
          });
          continue;
        }
        if (looksLikeScreenDump(normalizedText)) continue;

        // Strictly require a coding-agent surface when codingAgentsOnly is ON;
        // otherwise fall back to the promptOnly filter on general apps.
        const shouldTrack = isAiSurface || (!overlayConfig.codingAgentsOnly && looksLikePrompt(normalizedText, meta, overlayConfig.promptOnly, overlayConfig.allowedAgents));
        if (!shouldTrack) continue;
        if (overlayBlurTimer) {
          clearTimeout(overlayBlurTimer);
          overlayBlurTimer = null;
        }
        overlayBoxActive = true;
        lastFocusTarget = {
          hwnd,
          pid,
          processName,
          surfaceLabel,
          fieldName,
          text: normalizedText,
          rect,
        };
        anchorOverlayToRect(rect);
        emitOverlayState(true);
        overlayWindow?.webContents.send("procab:focus:changed", {
          processName,
          surfaceLabel,
          fieldName,
          text: normalizedText,
          hwnd,
          rect,
        });
      } catch {
        // Ignore malformed partial lines.
      }
    }
  });

  child.on("exit", (code, signal) => {
    if (uiaProc !== child) return;
    uiaProc = null;
    uiaStdoutBuffer = "";
    if (watcherHealthyTimer) {
      clearTimeout(watcherHealthyTimer);
      watcherHealthyTimer = null;
    }
    for (const [, resolve] of uiaPendingCmds) resolve(false);
    uiaPendingCmds.clear();
    if (!uiaIntentionallyStopped && !isQuitting && overlayConfig.liveFocusWatch) {
      const detail = uiaStderrTail.trim() || `exit code ${code ?? "null"}${signal ? ` (${signal})` : ""}`;
      scheduleWatcherRestart(detail);
    }
  });
}

function sendKeysToWindow(hwnd: number, keys: string): Promise<boolean> {
  if (process.platform !== "win32") return Promise.resolve(false);
  const safeHwnd = Number.isFinite(hwnd) && hwnd > 0 ? Math.trunc(hwnd) : 0;

  // Fast path (~40-60 ms): dispatch directly to the already-running PowerShell UIA helper (zero spawn/compile lag).
  if (uiaProc && !uiaProc.killed && uiaProc.stdin && !uiaProc.stdin.destroyed) {
    const id = ++uiaCmdSeq;
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        if (uiaPendingCmds.delete(id)) resolve(false);
      }, 2500);
      uiaPendingCmds.set(id, (ok) => {
        clearTimeout(timer);
        resolve(ok);
      });
      try {
        uiaProc?.stdin?.write(`${JSON.stringify({ cmd: "keys", id, hwnd: safeHwnd, keys })}\n`);
      } catch {
        clearTimeout(timer);
        uiaPendingCmds.delete(id);
        resolve(false);
      }
    });
  }

  // Fallback when Live Text-Box Watch is disabled in Settings.
  const cmd =
    safeHwnd > 0
      ? `Add-Type 'using System; using System.Runtime.InteropServices; public static class W { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); }'; [W]::SetForegroundWindow([IntPtr]${safeHwnd}) | Out-Null; Start-Sleep -Milliseconds 60; (New-Object -ComObject WScript.Shell).SendKeys('${keys}')`
      : `(New-Object -ComObject WScript.Shell).SendKeys('${keys}')`;
  return new Promise<boolean>((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", cmd],
      { windowsHide: true, timeout: 5000 },
      (err) => resolve(!err),
    );
  });
}

function showStudio(prompt?: string): void {
  if (!mainWindow) {
    mainWindow = createMainWindow();
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.moveTop();
  mainWindow.focus();
  if (prompt !== undefined && prompt.trim()) {
    if (mainWindow.webContents.isLoading()) {
      mainWindow.webContents.once("did-finish-load", () => {
        mainWindow?.webContents.send("procab:studio:loadPrompt", prompt);
      });
    } else {
      mainWindow.webContents.send("procab:studio:loadPrompt", prompt);
    }
  }
}

function startClipboardWatcher(): void {
  if (clipboardTimer) clearInterval(clipboardTimer);
  try {
    lastClipboardText = clipboard.readText();
  } catch {
    lastClipboardText = "";
  }
  clipboardTimer = setInterval(() => {
    if (!overlayConfig.clipboardWatch || !overlayWindow) return;
    let current = "";
    try {
      current = clipboard.readText();
    } catch {
      return;
    }
    if (current === lastClipboardText) return;
    lastClipboardText = current;
    if (!current.trim() || current.length > MAX_CLIPBOARD_LEN) return;
    overlayWindow.webContents.send("procab:clipboard:changed", current);
  }, 650);
}

function setupTray(): void {
  const icon = loadTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip("Procab — Always-On-Top Prompt Coach (Ctrl+Shift+Space)");
  updateTrayMenu();
  tray.on("click", () => {
    if (overlayExpanded) {
      setOverlayExpanded(false);
    } else {
      summonOverlayExpanded();
    }
  });
}

function registerIpc(store: DesktopDb): void {
  const listOptsSchema = z
    .object({
      query: z.string().optional(),
      domain: z.string().optional(),
      limit: z.number().int().min(1).max(500).optional(),
    })
    .optional();

  ipcMain.handle("procab:entries:list", (_evt, opts) => {
    return store.listEntries(listOptsSchema.parse(opts));
  });

  ipcMain.handle("procab:entries:upsert", (_evt, input) => {
    return store.upsertUserEntry(NewVocabEntryInputSchema.parse(input));
  });

  ipcMain.handle("procab:entries:remove", (_evt, id) => {
    return store.removeEntry(z.string().min(1).parse(id));
  });

  ipcMain.handle("procab:stats", () => store.getStats());

  ipcMain.handle("procab:history:list", (_evt, limit) => {
    return store.listHistory(z.number().int().min(1).max(200).optional().parse(limit));
  });

  ipcMain.handle("procab:history:save", (_evt, item) => {
    const parsed = z
      .object({
        prompt: z.string().min(1),
        rewritten: z.string().default(""),
        scoreOverall: z.number().min(0).max(100),
        taskLabel: z.string().default("General"),
      })
      .parse(item);
    return store.addHistory(parsed);
  });

  ipcMain.handle("procab:history:clear", () => {
    store.clearHistory();
  });

  ipcMain.handle("procab:ai:getConfig", () => store.getAiConfig());

  ipcMain.handle("procab:ai:setConfig", (_evt, config) => {
    const saved = store.setAiConfig(AiConfigSchema.parse(config));
    if (saved.provider === "ollama") {
      void warmOllamaModel(saved.ollamaUrl, saved.ollamaModel);
    } else {
      activeAiAbort?.abort();
      activeAiAbort = null;
    }
    emitOverlayState(true);
    return saved;
  });

  ipcMain.handle("procab:ai:ollamaStatus", async (_evt, baseUrl) => {
    const url = z.string().url().optional().parse(baseUrl) ?? store.getAiConfig().ollamaUrl;
    return listOllamaModels(url);
  });

  ipcMain.handle("procab:ai:createLocalModel", async (_evt, payload) => {
    const parsed = z
      .object({
        baseUrl: z.string().url().optional(),
        baseModel: z.string().min(1),
      })
      .parse(payload);
    const url = parsed.baseUrl ?? store.getAiConfig().ollamaUrl;
    const res = await createProcabOllamaModel(url, parsed.baseModel);
    if (res.ok) {
      const cur = store.getAiConfig();
      store.setAiConfig({ ...cur, provider: "ollama", ollamaUrl: url, ollamaModel: res.model });
      void warmOllamaModel(url, res.model);
      emitOverlayState(true);
    }
    return res;
  });

  ipcMain.handle("procab:ai:rewrite", async (evt, payload) => {
    const parsed = z
      .object({
        prompt: z.string().min(1),
        mode: z.enum(["surgical", "concise", "structured_md", "structured_xml", "spec"]),
        report: z.any().nullable(),
        isAuto: z.boolean().optional(),
        profile: z
          .object({
            stack: z.string().max(120).optional(),
            targetAgent: z.enum(["auto", "antigravity", "cursor", "claude_code", "chatgpt", "copilot"]).optional(),
            audience: z.enum(["beginner", "pro"]).optional(),
          })
          .optional(),
      })
      .parse(payload);
    const config = store.getAiConfig();
    if (parsed.isAuto && config.provider !== "ollama") {
      throw new Error("Auto-analysis is locked to local Ollama.");
    }
    activeAiAbort?.abort();
    const controller = new AbortController();
    activeAiAbort = controller;
    let lastEmit = 0;
    try {
      return await rewriteWithAi(
        parsed.prompt,
        parsed.mode as RewriteMode,
        config,
        parsed.report as AnalysisReport | null,
        controller.signal,
        (partial) => {
          if (controller.signal.aborted || evt.sender.isDestroyed()) return;
          const now = Date.now();
          if (now - lastEmit >= 45) {
            lastEmit = now;
            evt.sender.send("procab:ai:stream", partial);
          }
        },
        parsed.profile as Partial<PromptContextProfile> | undefined,
      );
    } finally {
      if (activeAiAbort === controller) {
        activeAiAbort = null;
      }
    }
  });

  ipcMain.handle("procab:ai:cancel", () => {
    activeAiAbort?.abort();
    activeAiAbort = null;
  });

  ipcMain.handle("procab:window:copyAndHide", (_evt, text) => {
    const parsed = z.string().parse(text);
    lastClipboardText = parsed;
    clipboard.writeText(parsed);
    mainWindow?.hide();
  });

  ipcMain.handle("procab:overlay:getConfig", () => overlayConfig);

  ipcMain.handle("procab:overlay:setConfig", (_evt, cfg) => {
    const parsed = z
      .object({
        enabled: z.boolean(),
        clipboardWatch: z.boolean(),
        liveFocusWatch: z.boolean(),
        promptOnly: z.boolean(),
        codingAgentsOnly: z.boolean().default(overlayConfig.codingAgentsOnly),
        allowedAgents: z.array(z.string().max(256)).max(60).default(overlayConfig.allowedAgents),
        autoLocalAi: z.boolean().default(overlayConfig.autoLocalAi),
        launchAtLogin: z.boolean().default(overlayConfig.launchAtLogin),
        hotkey: z.string().min(1).max(64).default(overlayConfig.hotkey),
        ignoredApps: z.array(z.string().max(48)).max(60).default(overlayConfig.ignoredApps),
      })
      .parse(cfg);
    applyOverlayConfig(parsed);
    return overlayConfig;
  });

  ipcMain.handle("procab:overlay:ignoreApp", (_evt, appName) => {
    const clean = z.string().min(1).max(48).parse(appName).trim().toLowerCase();
    const nextIgnored = [...new Set([...overlayConfig.ignoredApps, clean])].slice(0, 60);
    applyOverlayConfig({ ...overlayConfig, ignoredApps: nextIgnored });
    return overlayConfig;
  });

  ipcMain.handle("procab:spell:listWords", () => store.getCustomSpellWords());

  ipcMain.handle("procab:spell:addWord", (_evt, word) => {
    const next = store.addCustomSpellWord(z.string().min(1).max(64).parse(word));
    mainWindow?.webContents.send("procab:spell:updated", next);
    overlayWindow?.webContents.send("procab:spell:updated", next);
    return next;
  });

  ipcMain.handle("procab:spell:removeWord", (_evt, word) => {
    const next = store.removeCustomSpellWord(z.string().min(1).max(64).parse(word));
    mainWindow?.webContents.send("procab:spell:updated", next);
    overlayWindow?.webContents.send("procab:spell:updated", next);
    return next;
  });

  ipcMain.handle("procab:templates:list", () => store.listTemplates());

  ipcMain.handle("procab:templates:upsert", (_evt, input) => {
    return store.upsertTemplate(NewPromptTemplateInputSchema.parse(input));
  });

  ipcMain.handle("procab:templates:remove", (_evt, id) => {
    return store.removeTemplate(z.string().min(1).parse(id));
  });

  ipcMain.handle("procab:overlay:toggle", () => toggleOverlayVisibility());

  ipcMain.handle("procab:overlay:setExpanded", (_evt, expanded) => {
    setOverlayExpanded(z.boolean().parse(expanded));
  });

  ipcMain.handle("procab:overlay:setStage", (_evt, stage) => {
    setOverlayStage(z.enum(["orb", "pill", "card"]).parse(stage), true);
  });

  ipcMain.on("procab:overlay:setClickThrough", (_evt, ignore: unknown) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    if (overlayStage === "card") {
      overlayWindow.setIgnoreMouseEvents(false);
      return;
    }
    const shouldIgnore = Boolean(ignore);
    overlayWindow.setIgnoreMouseEvents(shouldIgnore, shouldIgnore ? { forward: true } : undefined);
  });

  ipcMain.handle("procab:overlay:getFocus", () => {
    if (!lastFocusTarget) return null;
    return {
      processName: lastFocusTarget.processName,
      surfaceLabel: lastFocusTarget.surfaceLabel,
      fieldName: lastFocusTarget.fieldName,
      text: lastFocusTarget.text,
      hwnd: lastFocusTarget.hwnd,
    };
  });

  ipcMain.handle("procab:overlay:resetPosition", () => {
    resetOverlayPosition();
  });

  ipcMain.handle("procab:watcher:getHealth", () => watcherHealth);

  ipcMain.handle("procab:watcher:restart", () => {
    stopUiaWatcher(true);
    if (overlayConfig.liveFocusWatch) {
      startUiaWatcher(true);
    }
    return watcherHealth;
  });

  ipcMain.handle("procab:diagnostics:snapshot", () => {
    const aiCfg = store.getAiConfig();
    const stats = store.getStats();
    const displays = screen.getAllDisplays().map((d) => ({
      width: d.bounds.width,
      height: d.bounds.height,
      scaleFactor: d.scaleFactor,
    }));
    const payload = {
      generatedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      packaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      displays,
      watcherHealth,
      hotkeyRegistered,
      overlayConfig: {
        enabled: overlayConfig.enabled,
        liveFocusWatch: overlayConfig.liveFocusWatch,
        promptOnly: overlayConfig.promptOnly,
        codingAgentsOnly: overlayConfig.codingAgentsOnly,
        allowedAgentCount: overlayConfig.allowedAgents.length,
        autoLocalAi: overlayConfig.autoLocalAi,
        clipboardWatch: overlayConfig.clipboardWatch,
        launchAtLogin: overlayConfig.launchAtLogin,
        hotkey: overlayConfig.hotkey,
        ignoredAppCount: overlayConfig.ignoredApps.length,
      },
      ai: {
        provider: aiCfg.provider,
        model: aiCfg.provider === "ollama" ? aiCfg.ollamaModel : aiCfg.apiModel,
      },
      db: {
        entries: stats.entries,
        userEntries: stats.userEntries,
        historyCount: stats.historyCount,
        recoveredFromCorrupt: store.recoveredFromCorrupt,
      },
      recentLogs: logger?.readTail(30) ?? [],
    };
    return JSON.stringify(payload, null, 2);
  });

  ipcMain.handle("procab:overlay:openStudio", (_evt, prompt) => {
    hideOverlayDockForStudio();
    showStudio(z.string().optional().parse(prompt));
  });

  ipcMain.handle("procab:clipboard:read", () => {
    try {
      return clipboard.readText();
    } catch {
      return "";
    }
  });

  ipcMain.handle("procab:overlay:copyAndHide", (_evt, text) => {
    const parsed = z.string().parse(text);
    lastClipboardText = parsed;
    clipboard.writeText(parsed);
    setOverlayExpanded(false);
  });

  // Hide the overlay HWND completely while pasting so Windows returns foreground ownership cleanly to target app,
  // then re-show the compact orb inactive afterward — zero setBounds resize needed.
  const hideOverlayAndSend = async (hwnd: number, keys: "replace" | "^v"): Promise<boolean> => {
    overlayStage = "orb";
    overlayExpanded = false;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      overlayWindow.hide();
    }
    emitOverlayState(true);
    await new Promise((r) => setTimeout(r, 35));
    const ok = await sendKeysToWindow(hwnd, keys);
    if (overlayConfig.enabled && overlayWindow && !overlayWindow.isDestroyed() && !isQuitting) {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      overlayWindow.setAlwaysOnTop(true, "screen-saver");
      overlayWindow.showInactive();
    }
    requestUiaResync();
    return ok;
  };

  ipcMain.handle("procab:overlay:pasteBack", (_evt, text) => {
    const parsed = z.string().parse(text);
    lastClipboardText = parsed;
    clipboard.writeText(parsed);
    const hwnd = lastFocusTarget?.hwnd ?? 0;
    return hideOverlayAndSend(hwnd, "^v");
  });

  // Explicitly user-triggered full text-box replacement (Ctrl+A, Ctrl+V) preserving the user's prior clipboard.
  ipcMain.handle("procab:overlay:replaceInBox", async (_evt, text) => {
    const parsed = z.string().parse(text);
    const prevClip = (() => {
      try {
        return clipboard.readText();
      } catch {
        return "";
      }
    })();
    lastClipboardText = parsed;
    clipboard.writeText(parsed);
    const hwnd = lastFocusTarget?.hwnd ?? 0;
    const ok = await hideOverlayAndSend(hwnd, "replace");
    if (ok && lastFocusTarget) {
      lastFocusTarget = { ...lastFocusTarget, text: parsed };
    }
    setTimeout(() => {
      lastClipboardText = prevClip;
      clipboard.writeText(prevClip);
    }, 260);
    return ok;
  });

  // Inline 1-click fix: apply replacement straight into the active text box without leaving the app or opening the card.
  ipcMain.handle("procab:overlay:applyInlineFix", async (_evt, text) => {
    const parsed = z.string().parse(text);
    const prevClip = (() => {
      try {
        return clipboard.readText();
      } catch {
        return "";
      }
    })();
    lastClipboardText = parsed;
    clipboard.writeText(parsed);
    const hwnd = lastFocusTarget?.hwnd ?? 0;
    const ok = await sendKeysToWindow(hwnd, "replace");
    if (ok && lastFocusTarget) {
      lastFocusTarget = { ...lastFocusTarget, text: parsed };
    }
    setTimeout(() => {
      lastClipboardText = prevClip;
      clipboard.writeText(prevClip);
    }, 260);
    return ok;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => showStudio());

  void app.whenReady().then(async () => {
    if (process.platform === "win32") {
      app.setAppUserModelId("com.procab.studio");
    }
    const userDataDir = app.getPath("userData");
    logger = new DesktopLogger(path.join(userDataDir, "logs"));
    logger.info("boot", "Procab desktop starting", { version: app.getVersion(), platform: process.platform });

    process.on("uncaughtException", (err) => {
      logger?.error("process", "Uncaught exception", { message: err.message });
    });
    process.on("unhandledRejection", (reason) => {
      const msg = reason instanceof Error ? reason.message : String(reason);
      logger?.error("process", "Unhandled rejection", { message: msg });
    });

    // Spawn UIA watcher immediately in parallel with WASM SQLite + window boot to hide PowerShell's ~1.2s CLR startup.
    startUiaWatcher(true);
    const dbPath = path.join(userDataDir, "procab.db");
    const secretCipher = createSafeStorageCipher(safeStorage);
    db = await DesktopDb.open(dbPath, {
      secretCipher,
      onRecovered(backupPath, reason) {
        logger?.error("db", "Recovered corrupted SQLite database", { backupPath, reason });
      },
    });
    overlayConfig = db.getOverlayConfig();
    if (!overlayConfig.liveFocusWatch) {
      stopUiaWatcher(true);
    }
    registerIpc(db);
    mainWindow = createMainWindow();
    overlayWindow = createOverlayWindow();
    setupTray();
    startClipboardWatcher();

    screen.on("display-metrics-changed", reclampWindowsToDisplays);
    screen.on("display-removed", reclampWindowsToDisplays);
    screen.on("display-added", reclampWindowsToDisplays);

    // Auto-select a fallback model only when the configured model isn't installed, then preload into RAM so first AI click doesn't time out.
    void (async () => {
      if (!db) return;
      const cfg = db.getAiConfig();
      if (cfg.provider !== "ollama") return;
      const status = await listOllamaModels(cfg.ollamaUrl);
      if (!status.online || status.models.length === 0) return;
      const preferred = status.models.includes(cfg.ollamaModel)
        ? cfg.ollamaModel
        : chooseOllamaModel(cfg.ollamaModel, status.models);
      const activeModel = preferred ?? cfg.ollamaModel;
      if (preferred && preferred !== cfg.ollamaModel) {
        db.setAiConfig({ ...cfg, ollamaModel: preferred });
      }
      await warmOllamaModel(cfg.ollamaUrl, activeModel);
    })();

    registerOverlayHotkey(overlayConfig.hotkey);
    if (overlayConfig.launchAtLogin) {
      applyLaunchAtLogin(true);
    }
  });

  app.on("will-quit", () => {
    isQuitting = true;
    if (overlayMoveSaveTimer) {
      clearTimeout(overlayMoveSaveTimer);
      overlayMoveSaveTimer = null;
    }
    if (overlayBlurTimer) {
      clearTimeout(overlayBlurTimer);
      overlayBlurTimer = null;
    }
    stopUiaWatcher(true);
    if (clipboardTimer) clearInterval(clipboardTimer);
    globalShortcut.unregisterAll();
    screen.removeListener("display-metrics-changed", reclampWindowsToDisplays);
    screen.removeListener("display-removed", reclampWindowsToDisplays);
    screen.removeListener("display-added", reclampWindowsToDisplays);
    db?.close();
    db = null;
    logger?.info("boot", "Procab desktop exited cleanly");
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" && isQuitting) {
      app.quit();
    }
  });
}
