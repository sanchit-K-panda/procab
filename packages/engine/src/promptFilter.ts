/**
 * Pure filter deciding whether live text captured from another Windows app's
 * focused input box is a coding-agent prompt worth coaching. It skips
 * URL bars, search boxes, passwords, raw JSON, and casual chats.
 */
export interface FocusMeta {
  readonly processName: string;
  readonly fieldName: string;
  readonly windowTitle?: string;
  readonly urlHost?: string;
}

const IGNORED_FIELD_RE = /\b(?:address(?: and search)? bar|omnibox|location bar|url|search with|find in page|filter files|username|email|password|otp|pin|credit card|card number|cvv|phone)\b/i;

const AI_PROCESS_RE = /\b(?:antigravity|claude|chatgpt|cursor|windsurf|code|devenv|zed|trae|kiro|cody|copilot|opencode|aider|perplexity|poe)\b/i;

const AI_WINDOW_TITLE_RE = /\b(?:antigravity|chatgpt|claude|gemini|perplexity|poe|deepseek|grok|copilot|cursor|windsurf|ai studio|firebase studio|project idx|replit|lovable|v0|bolt\.new|stackblitz|codesandbox|codex|devin|jules|base44|emergent|same\.new|tempo)\b/i;

const ALLOWED_WEB_AGENT_HOSTS: readonly string[] = [
  "claude.ai",
  "chatgpt.com",
  "chat.openai.com",
  "gemini.google.com",
  "aistudio.google.com",
  "idx.google.com",
  "firebase.studio",
  "jules.google.com",
  "replit.com",
  "lovable.dev",
  "gptengineer.app",
  "v0.dev",
  "bolt.new",
  "stackblitz.com",
  "codesandbox.io",
  "cursor.com",
  "windsurf.com",
  "codeium.com",
  "perplexity.ai",
  "poe.com",
  "chat.deepseek.com",
  "grok.com",
  "copilot.microsoft.com",
  "base44.com",
  "emergent.sh",
  "same.new",
  "tempo.new",
];

const TECH_PROMPT_CUE_RE = /\b(?:build|create|add|implement|write|make|fix|debug|diagnose|refactor|optimize|profile|design|architect|review|explain|compare|analyze|audit|migrate|convert|extract|remove|delete|update|validate|parse|generate|test|benchmark|document|rewrite|simplify|split|merge|replace|enforce|configure|deploy|secure|sanitize|harden|prevent|stop|reduce|eliminate|overlay|prompt|prompts|prompting|code|api|endpoint|sql|query|database|schema|table|redis|cache|debounce|throttle|idempotent|async|promise|thread|race|deadlock|memory|latency|p95|error|bug|crash|exception|stack|trace|function|helper|helpers|guard|clause|clauses|pure|strict|type|types|typescript|javascript|python|rust|go|react|nextjs|electron|css|html|tailwind|vite|vitest|pytest|git|branch|diff|pr|commit|docker|kubernetes|auth|token|jwt|oauth|webhook|regex|cli|script|powershell|llm|ollama|model|claude|chatgpt|gemini|antigravity|browser|extension|window|ui|ux|component|state|store|hook)\b/i;

const SINGLE_PHRASE_ALLOW_RE = /^\s*(?:fix|update|clean up|refactor|optimize|debug|check|explain)\s+(?:this|it|that)\b/i;

const SHELL_OR_PATH_RE = /^(?:https?:\/\/\S+$|[A-Za-z]:\\|\.{0,2}\/|git\s+|npm\s+|pnpm\s+|yarn\s+|pip\s+|cd\s+|ls\s+|dir\s+|docker\s+|curl\s+|SELECT\s+|INSERT\s+|UPDATE\s+|DELETE\s+)/i;

const UI_CHROME_LINE_RE = /^(?:toggle sidebar|search conversations|more actions|new conversation|load older messages|conversation log|agent said|thought for \d+s|accept|reject)$/i;

const PLACEHOLDER_ECHO_RE = /^(?:ask anything(?:,\s*@ to mention.*|\.{3}|…)?|message\s+(?:chatgpt|claude|gemini|input)|type a message(?:\.{3}|…)?|send a message(?:\.{3}|…)?|how can i help(?: you today)?\??|what can i help(?: with)?\??)$/i;

/** Normalizes a raw browser address-bar string into a lowercase hostname (empty for internal/non-web URLs). */
export function extractHostFromUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    // Reject non-http(s) schemes (chrome://, opera://, javascript:, data:, etc.), while keeping bare host:port.
    if (!/^[a-z0-9.-]+:\d+(?:[/?#]|$)/i.test(trimmed)) return "";
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
    if (!host) return "";
    return host.includes(".") || host === "localhost" ? host : "";
  } catch {
    return "";
  }
}

function normalizeAllowedEntry(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  const asHost = extractHostFromUrl(trimmed);
  if (asHost) return asHost;
  return trimmed.replace(/^https?:\/\//, "").split(/[/?#]/)[0]?.replace(/:\d+$/, "").replace(/\.+$/, "") ?? "";
}

function hostMatchesDomain(host: string, domain: string): boolean {
  const cleanHost = host.trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
  const cleanDomain = domain.trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
  if (!cleanHost || !cleanDomain) return false;
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

/**
 * Some Chromium/Electron inputs (including Antigravity's ComboBox) report their aria-label
 * or placeholder text through UIA ValuePattern/TextPattern when the box is empty.
 */
export function isPlaceholderEcho(rawText: string, fieldName: string): boolean {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.length > 80) return false;
  const normField = fieldName.trim().toLowerCase();
  if (normField && trimmed.toLowerCase() === normField) return true;
  return PLACEHOLDER_ECHO_RE.test(trimmed);
}

export function looksLikeScreenDump(rawText: string): boolean {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return false;
  let chromeHits = 0;
  for (const line of lines) {
    if (UI_CHROME_LINE_RE.test(line)) chromeHits += 1;
  }
  if (chromeHits >= 2) return true;
  if (lines.length >= 12) {
    const shortLines = lines.filter((l) => l.length <= 36).length;
    if (shortLines / lines.length >= 0.7) return true;
  }
  return false;
}

function isStructuredDataBlob(trimmed: string): boolean {
  return (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    trimmed.startsWith("eyJ") // JWT
  );
}

export function isIgnoredFieldMeta(meta: FocusMeta): boolean {
  return IGNORED_FIELD_RE.test(meta.fieldName);
}

/**
 * Strictly checks whether the focused surface is a known desktop or web coding agent
 * (or matches the user's custom allowedAgents list of domains/titles/processes).
 * Generic browser chat/reply/search inputs are intentionally rejected.
 */
export function isCodingAgentSurface(meta: FocusMeta, allowedCustom: readonly string[] = []): boolean {
  if (isIgnoredFieldMeta(meta)) return false;
  if (AI_PROCESS_RE.test(meta.processName)) return true;

  const host = meta.urlHost ? extractHostFromUrl(meta.urlHost) : "";
  if (host) {
    if (ALLOWED_WEB_AGENT_HOSTS.some((d) => hostMatchesDomain(host, d))) return true;
    for (const rawEntry of allowedCustom) {
      const entry = normalizeAllowedEntry(rawEntry);
      if (!entry) continue;
      if ((entry.includes(".") || entry === "localhost") && hostMatchesDomain(host, entry)) return true;
    }
    // When the real browser URL host is known and not allowlisted, never fall back to tab titles
    // (prevents Gmail/WhatsApp/Discord/Google Search titles mentioning "Claude" or "replit.com" from matching).
    return false;
  }

  if (meta.windowTitle && AI_WINDOW_TITLE_RE.test(meta.windowTitle)) return true;

  if (allowedCustom.length > 0) {
    const procLower = meta.processName.trim().toLowerCase().replace(/\.exe$/i, "");
    const titleLower = (meta.windowTitle ?? "").trim().toLowerCase();
    for (const rawEntry of allowedCustom) {
      const entry = normalizeAllowedEntry(rawEntry);
      if (!entry) continue;
      if (procLower && procLower.includes(entry)) return true;
      if (!entry.includes(".") && titleLower && titleLower.includes(entry)) return true;
    }
  }
  return false;
}

export function isAiOrCodingSurface(meta: FocusMeta, allowedCustom: readonly string[] = []): boolean {
  return isCodingAgentSurface(meta, allowedCustom);
}

export function looksLikePrompt(
  rawText: string,
  meta: FocusMeta,
  promptOnly = true,
  allowedCustom: readonly string[] = [],
): boolean {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.length > 12_000) return false;
  if (isIgnoredFieldMeta(meta)) return false;
  if (SHELL_OR_PATH_RE.test(trimmed)) return false;
  if (isStructuredDataBlob(trimmed)) return false;
  if (looksLikeScreenDump(trimmed)) return false;
  if (/^[\d\s.,:/+\-()]+$/.test(trimmed)) return false;

  if (!promptOnly) {
    return trimmed.length >= 6;
  }

  if (SINGLE_PHRASE_ALLOW_RE.test(trimmed)) return true;

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 4) return false;

  // Dedicated AI / coding agent surfaces always qualify once the user types >= 4 words.
  if (isCodingAgentSurface(meta, allowedCustom)) return true;

  // On general web text boxes / apps, require prompting or technical cues so casual chats stay quiet.
  return TECH_PROMPT_CUE_RE.test(trimmed);
}

export function formatSurfaceLabel(processName: string, windowTitle = "", urlHost = ""): string {
  const lower = processName.toLowerCase();
  const host = urlHost ? extractHostFromUrl(urlHost) : "";
  const titleLower = host ? "" : windowTitle.toLowerCase();
  if (lower.includes("antigravity") || titleLower.includes("antigravity")) return "ANTIGRAVITY";
  if (lower.includes("claude") || titleLower.includes("claude") || hostMatchesDomain(host, "claude.ai")) return "CLAUDE";
  if (lower.includes("replit") || titleLower.includes("replit") || hostMatchesDomain(host, "replit.com")) return "REPLIT";
  if (titleLower.includes("lovable") || hostMatchesDomain(host, "lovable.dev") || hostMatchesDomain(host, "gptengineer.app")) return "LOVABLE";
  if (titleLower.includes("v0") || hostMatchesDomain(host, "v0.dev")) return "V0";
  if (titleLower.includes("bolt.new") || hostMatchesDomain(host, "bolt.new")) return "BOLT";
  if (titleLower.includes("stackblitz") || hostMatchesDomain(host, "stackblitz.com")) return "STACKBLITZ";
  if (titleLower.includes("codesandbox") || hostMatchesDomain(host, "codesandbox.io")) return "CODESANDBOX";
  if (titleLower.includes("project idx") || titleLower.includes("firebase studio") || hostMatchesDomain(host, "idx.google.com") || hostMatchesDomain(host, "firebase.studio")) return "IDX";
  if (lower.includes("chatgpt") || titleLower.includes("chatgpt") || hostMatchesDomain(host, "chatgpt.com") || hostMatchesDomain(host, "chat.openai.com")) return "CHATGPT";
  if (titleLower.includes("gemini") || titleLower.includes("ai studio") || hostMatchesDomain(host, "gemini.google.com") || hostMatchesDomain(host, "aistudio.google.com")) return "GEMINI";
  if (lower.includes("perplexity") || titleLower.includes("perplexity") || hostMatchesDomain(host, "perplexity.ai")) return "PERPLEXITY";
  if (titleLower.includes("deepseek") || hostMatchesDomain(host, "chat.deepseek.com")) return "DEEPSEEK";
  if (titleLower.includes("grok") || hostMatchesDomain(host, "grok.com")) return "GROK";
  if (titleLower.includes("codex")) return "CODEX";
  if (titleLower.includes("devin")) return "DEVIN";
  if (lower.includes("copilot") || titleLower.includes("copilot") || hostMatchesDomain(host, "copilot.microsoft.com")) return "COPILOT";
  if (lower.includes("cursor") || titleLower.includes("cursor") || hostMatchesDomain(host, "cursor.com")) return "CURSOR";
  if (lower.includes("windsurf") || titleLower.includes("windsurf") || hostMatchesDomain(host, "windsurf.com")) return "WINDSURF";
  if (lower === "code" || lower.includes("vscode") || titleLower.includes("visual studio code")) return "VS CODE";
  if (lower.includes("chrome")) return "CHROME";
  if (lower.includes("msedge") || lower.includes("edge")) return "EDGE";
  if (lower.includes("firefox")) return "FIREFOX";
  if (lower.includes("brave")) return "BRAVE";
  if (lower.includes("arc")) return "ARC";
  const clean = processName.replace(/\.exe$/i, "").replace(/[^A-Za-z0-9 ]+/g, " ").trim();
  return (clean || "APP").slice(0, 12).toUpperCase();
}
