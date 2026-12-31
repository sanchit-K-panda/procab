/**
 * Pure filter deciding whether live text captured from another Windows app's
 * focused input box is a (technical) prompt worth coaching — avoiding noise
 * in URL bars, search boxes, passwords, raw JSON, or casual personal chats.
 */
export interface FocusMeta {
  readonly processName: string;
  readonly fieldName: string;
  readonly windowTitle?: string;
}

const IGNORED_FIELD_RE = /\b(?:address(?: and search)? bar|omnibox|location bar|url|search with|find in page|filter files|username|email|password|otp|pin|credit card|card number|cvv|phone)\b/i;

const AI_PROCESS_RE = /\b(?:antigravity|claude|chatgpt|cursor|windsurf|code|devenv|zed|trae|kiro|cody|copilot|perplexity|poe)\b/i;

const AI_WINDOW_TITLE_RE = /\b(?:antigravity|chatgpt|claude|gemini|perplexity|poe|deepseek|grok|copilot|cursor|windsurf|ai studio|v0|bolt\.new|lovable)\b/i;

const BROWSER_PROCESS_RE = /\b(?:chrome|msedge|edge|firefox|brave|opera|arc|vivaldi|chromium)\b/i;

const PROMPT_FIELD_RE = /\b(?:message|prompt|ask|chat|composer|reply|instruction|input|query|question|type a message|talk to)\b/i;

const TECH_PROMPT_CUE_RE = /\b(?:build|create|add|implement|write|make|fix|debug|diagnose|refactor|optimize|profile|design|architect|review|explain|compare|analyze|audit|migrate|convert|extract|remove|delete|update|validate|parse|generate|test|benchmark|document|rewrite|simplify|split|merge|replace|enforce|configure|deploy|secure|sanitize|harden|prevent|stop|reduce|eliminate|overlay|prompt|prompts|prompting|code|api|endpoint|sql|query|database|schema|table|redis|cache|debounce|throttle|idempotent|async|promise|thread|race|deadlock|memory|latency|p95|error|bug|crash|exception|stack|trace|function|helper|helpers|guard|clause|clauses|pure|strict|type|types|typescript|javascript|python|rust|go|react|nextjs|electron|css|html|tailwind|vite|vitest|pytest|git|branch|diff|pr|commit|docker|kubernetes|auth|token|jwt|oauth|webhook|regex|cli|script|powershell|llm|ollama|model|claude|chatgpt|gemini|antigravity|browser|extension|window|ui|ux|component|state|store|hook)\b/i;

const SINGLE_PHRASE_ALLOW_RE = /^\s*(?:fix|update|clean up|refactor|optimize|debug|check|explain)\s+(?:this|it|that)\b/i;

const SHELL_OR_PATH_RE = /^(?:https?:\/\/\S+$|[A-Za-z]:\\|\.{0,2}\/|git\s+|npm\s+|pnpm\s+|yarn\s+|pip\s+|cd\s+|ls\s+|dir\s+|docker\s+|curl\s+|SELECT\s+|INSERT\s+|UPDATE\s+|DELETE\s+)/i;

const UI_CHROME_LINE_RE = /^(?:toggle sidebar|search conversations|more actions|new conversation|load older messages|conversation log|agent said|thought for \d+s|accept|reject)$/i;

const PLACEHOLDER_ECHO_RE = /^(?:ask anything(?:,\s*@ to mention.*|\.{3}|…)?|message\s+(?:chatgpt|claude|gemini|input)|type a message(?:\.{3}|…)?|send a message(?:\.{3}|…)?|how can i help(?: you today)?\??|what can i help(?: with)?\??)$/i;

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

export function isAiOrCodingSurface(meta: FocusMeta): boolean {
  if (AI_PROCESS_RE.test(meta.processName)) return true;
  if (meta.windowTitle && AI_WINDOW_TITLE_RE.test(meta.windowTitle)) return true;
  if (BROWSER_PROCESS_RE.test(meta.processName) && PROMPT_FIELD_RE.test(meta.fieldName)) return true;
  return false;
}

export function looksLikePrompt(
  rawText: string,
  meta: FocusMeta,
  promptOnly = true,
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

  // Dedicated AI / IDE prompt boxes always qualify once the user types >= 4 words.
  if (isAiOrCodingSurface(meta)) return true;

  // On general web text boxes / apps, require prompting or technical cues so casual chats stay quiet.
  return TECH_PROMPT_CUE_RE.test(trimmed);
}

export function formatSurfaceLabel(processName: string, windowTitle = ""): string {
  const lower = processName.toLowerCase();
  const titleLower = windowTitle.toLowerCase();
  if (lower.includes("antigravity") || titleLower.includes("antigravity")) return "ANTIGRAVITY";
  if (lower.includes("claude") || titleLower.includes("claude")) return "CLAUDE";
  if (lower.includes("chatgpt") || titleLower.includes("chatgpt")) return "CHATGPT";
  if (titleLower.includes("gemini") || titleLower.includes("ai studio")) return "GEMINI";
  if (lower.includes("perplexity") || titleLower.includes("perplexity")) return "PERPLEXITY";
  if (titleLower.includes("deepseek")) return "DEEPSEEK";
  if (titleLower.includes("grok")) return "GROK";
  if (lower.includes("cursor") || titleLower.includes("cursor")) return "CURSOR";
  if (lower.includes("windsurf") || titleLower.includes("windsurf")) return "WINDSURF";
  if (lower === "code" || lower.includes("vscode") || titleLower.includes("visual studio code")) return "VS CODE";
  if (lower.includes("chrome")) return "CHROME";
  if (lower.includes("msedge") || lower.includes("edge")) return "EDGE";
  if (lower.includes("firefox")) return "FIREFOX";
  if (lower.includes("brave")) return "BRAVE";
  if (lower.includes("arc")) return "ARC";
  const clean = processName.replace(/\.exe$/i, "").replace(/[^A-Za-z0-9 ]+/g, " ").trim();
  return (clean || "APP").slice(0, 12).toUpperCase();
}
