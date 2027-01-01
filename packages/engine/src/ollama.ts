import { detectTaskType, looksLikeGibberish, splitPromptSections } from "./analyzer";
import { extractPromptIntent, formatCloudIntentContext, formatCompactLocalContext } from "./intent";
import { similarityRatio } from "./stem";
import {
  AiRewriteResultSchema,
  type AiConfig,
  type AiRewriteResult,
  type AnalysisReport,
  type PromptContextProfile,
  type PromptIntentBrief,
  type RewriteMode,
  type TaskType,
} from "./types";

export class AiClientError extends Error {
  constructor(
    message: string,
    readonly code: "disabled" | "unreachable" | "http_error" | "timeout" | "invalid_output" | "missing_key",
  ) {
    super(message);
    this.name = "AiClientError";
  }
}

export type OllamaModelTier =
  | "recommended"
  | "capable"
  | "reasoning_slow"
  | "cloud"
  | "embedding"
  | "vision";

export interface CloudProviderPreset {
  readonly id: string;
  readonly label: string;
  readonly apiBaseUrl: string;
  readonly apiModel: string;
  readonly note: string;
}

export const CLOUD_PROVIDER_PRESETS: readonly CloudProviderPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    apiBaseUrl: "https://api.openai.com/v1",
    apiModel: "gpt-4o-mini",
    note: "Fast, reliable JSON prompt optimization",
  },
  {
    id: "groq",
    label: "Groq",
    apiBaseUrl: "https://api.groq.com/openai/v1",
    apiModel: "llama-3.3-70b-versatile",
    note: "Ultra-fast inference (~0.5s rewrites)",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    apiBaseUrl: "https://openrouter.ai/api/v1",
    apiModel: "anthropic/claude-3.5-sonnet",
    note: "Access Claude, GPT, Gemini, Qwen with one key",
  },
  {
    id: "gemini",
    label: "Gemini",
    apiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiModel: "gemini-2.5-flash",
    note: "Google Gemini OpenAI-compatible endpoint",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    apiBaseUrl: "https://api.deepseek.com/v1",
    apiModel: "deepseek-chat",
    note: "Strong coding-prompt understanding",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    apiBaseUrl: "http://127.0.0.1:1234/v1",
    apiModel: "local-model",
    note: "Local OpenAI-compatible server",
  },
];

export const PROCAB_CUSTOM_MODEL_NAME = "procab-coach";

/** First-token budget covers a cold model load + prompt evaluation on CPU. */
const OLLAMA_MIN_FIRST_TOKEN_MS = 45_000;
const OLLAMA_IDLE_BETWEEN_TOKENS_MS = 20_000;
const OLLAMA_TOTAL_CAP_MS = 150_000;
const OLLAMA_KEEP_ALIVE = "30m";
const OLLAMA_FAST_MODEL_MAX_B = 4;
const OLLAMA_FAST_MODEL_MIN_B = 1;

const MODE_INSTRUCTIONS: Readonly<Record<RewriteMode, string>> = {
  surgical:
    "Upgrade rough/vibe phrasing into exact software engineering terms, cut filler, add concise missing guardrails (scope lock / verification) without bloating the prompt, and preserve the user's exact goal.",
  concise:
    "Compress into sharp, imperative engineering instructions with zero filler while preserving every technical requirement, file path, and constraint.",
  structured_md:
    "Rewrite into crisp Markdown sections: ### Task, ### Context/Reproduction (if bug), ### Constraints (positive targets + Scope Lock), ### Verification. Mark missing details briefly without literal angle-bracket placeholders.",
  structured_xml:
    "Rewrite into clean XML tags optimized for coding agents: <task>, <constraints>, <verification>, <output_format>. Mark missing details briefly without literal angle-bracket placeholders.",
  spec:
    "Expand into a tight engineering mini-spec with Goal, Technical Requirements (quantified), Scope Lock / Non-goals, Edge Cases, and Executable Verification Criteria.",
};

export const PROCAB_LOCAL_SYSTEM_PROMPT = [
  "You are Procab, a senior software architect who upgrades rough developer and vibe-coder prompts into precise instructions for AI coding agents.",
  "STRICT RULES:",
  "1. Output ONLY the upgraded coding prompt. No greetings, labels, quotes, or commentary.",
  "2. Preserve the user's exact task type and goal. Keep planning, audit, and roadmap questions as planning, audit, or roadmap requests. Never turn an open question into an 'Implement' command.",
  "3. NEVER invent unmentioned features, APIs, libraries, or file uploads, and NEVER output literal '<placeholder>'.",
  "4. Preserve every code block, `symbol`, file path, CLI command, URL, and existing section block (such as Constraints, Verification, Expected/Actual) verbatim.",
  "5. Use exact software engineering terminology where it fits the user's intent, lead with a clear imperative verb (List, Audit, Diagnose, Refactor, Implement, Optimize), cut conversational filler ('ok so', 'please', 'maybe'), and fix spelling.",
  "6. Never answer the prompt itself.",
].join("\n");

interface FewShotPair {
  readonly user: string;
  readonly assistant: string;
}

const LOCAL_FEW_SHOTS: Readonly<Record<"bug" | "build" | "plan" | "refine", readonly FewShotPair[]>> = {
  bug: [
    {
      user: "<raw_prompt>\nfix the login button its broken and freezes the ui when clicking twice\n</raw_prompt>",
      assistant:
        "Diagnose and fix the login submit handler in `<login-component>`: prevent duplicate requests with an idempotent submit and disabled loading state, and move blocking work off the main thread. Identify the root cause before editing, keep unrelated files unchanged, and verify with unit tests.",
    },
    {
      user: "<raw_prompt>\nhey my checkout api crashes when two requests hit at the same time fix it without breaking anything\n</raw_prompt>",
      assistant:
        "Diagnose and fix the race condition in `<checkout-endpoint>` under concurrent requests. Enforce atomic database updates or locking with explicit error handling, apply a minimal diff preserving existing API contracts, and add a concurrency regression test.",
    },
  ],
  plan: [
    {
      user: "<raw_prompt>\nso lets look at what is left to finish in this app and what we can improve to match the reference tool\n</raw_prompt>",
      assistant:
        "Audit the app codebase to identify remaining work and missing features needed to reach parity with the reference tool. Group findings by priority with concrete file references and tradeoffs, without modifying code.",
    },
    {
      user: "<raw_prompt>\nwhat all features are missing in our editor right now compared to another editor\n</raw_prompt>",
      assistant:
        "Run a gap analysis comparing the current editor against the target feature set. List missing capabilities, partially wired behavior, and recommended next slices ranked by impact and effort.",
    },
  ],
  build: [
    {
      user: "<raw_prompt>\nok so make a user list page that doesnt load everything at once and looks nice\n</raw_prompt>",
      assistant:
        "Implement the user list view using cursor-based pagination (25 items/page), a skeleton loader with empty and error states, and consistent spacing/WCAG AA contrast matching existing design tokens. Outline the file plan before editing, then verify with typecheck and tests.",
    },
    {
      user: "<raw_prompt>\nadd auth so only admins can delete items and keep users logged in\n</raw_prompt>",
      assistant:
        "Implement a server-side RBAC authorization guard returning 403 for non-admin DELETE requests and HttpOnly refresh-token session persistence with rotation. Scope changes to the auth middleware and route handler, and add integration tests covering unauthorized and expired-token cases.",
    },
  ],
  refine: [
    {
      user: "<raw_prompt>\nclean up this messy function its too slow and make sure it works\n</raw_prompt>",
      assistant:
        "Refactor `<target-function>` into pure helpers with early-return guard clauses and strict types (behavior-preserving minimal diff). Profile and optimize the hot path to reduce allocations, then run the existing test suite and typecheck to verify zero regressions.",
    },
    {
      user: "<raw_prompt>\nwrite some tests for the checkout code and edge cases etc\n</raw_prompt>",
      assistant:
        "Add deterministic unit tests for `<checkout-module>` using boundary value analysis (empty cart, zero/negative totals, max limits, invalid currency) and error propagation. Mock external calls so the suite runs offline in <500ms.",
    },
  ],
};

function selectLocalFewShots(taskType: TaskType): readonly FewShotPair[] {
  if (taskType === "bug_fix") return LOCAL_FEW_SHOTS.bug;
  if (taskType === "planning" || taskType === "general") return LOCAL_FEW_SHOTS.plan;
  if (taskType === "refactor" || taskType === "performance" || taskType === "testing") {
    return LOCAL_FEW_SHOTS.refine;
  }
  return LOCAL_FEW_SHOTS.build;
}

function buildLocalSystemPrompt(mode: RewriteMode): string {
  return `${PROCAB_LOCAL_SYSTEM_PROMPT}\nMode: ${MODE_INSTRUCTIONS[mode]}`;
}

/** Full intent-grounded JSON contract for capable cloud / OpenAI-compatible models (Engine 3). */
function buildCloudSystemPrompt(mode: RewriteMode, brief: PromptIntentBrief): string {
  const explainStyle =
    brief.audience === "beginner"
      ? "Write each `why` in plain, friendly English for a beginner developer / vibe coder explaining HOW this technical upgrade prevents AI mistakes or produces better code."
      : "Keep each `why` terse, technical, and high-signal for an experienced engineer.";

  return [
    "You are Procab, a Staff Software Engineer & Prompt Architect for AI coding agents (Antigravity, Cursor, Claude Code, Copilot, ChatGPT).",
    "Your job is to deeply understand the engineering IDEA behind a rough developer prompt and rewrite it so any coding AI executes it accurately on the first try.",
    "STRICT RULES:",
    "1. NEVER do English-literature rephrasing (do NOT just swap casual words for fancy synonyms). Upgrade the prompt with real software engineering concepts, exact CS terms, explicit scope boundaries, and executable verification.",
    "2. Preserve every fenced code block, inline `code`, file path, symbol name, CLI command, and URL verbatim.",
    "3. Lead with a direct imperative verb, use positive target framing ('Use X' over bare 'Don't do Y'), cut polite padding/hedges, and fix spelling mistakes.",
    "4. Do NOT answer or implement the prompt. Only rewrite the prompt itself.",
    "5. Do NOT invent fake file names, fake metrics, or requirements the user didn't ask for; use concise `<specify ...>` placeholders ONLY for critical missing facts (such as target file or exact error).",
    `6. Mode: ${MODE_INSTRUCTIONS[mode]}`,
    `7. Explanations: ${explainStyle}`,
    "8. Respond strictly as valid JSON matching:",
    '{"rewritten":"string","summary":"1-sentence plain-English summary of why this prompt will get much better code","changes":[{"before":"original rough phrase or missing guardrail","after":"upgraded technical wording","why":"concrete reason this helps the AI coding agent"}]}',
  ].join("\n");
}

function buildCloudUserPrompt(prompt: string, brief: PromptIntentBrief): string {
  return [
    "<intent_brief>",
    formatCloudIntentContext(brief),
    "</intent_brief>",
    "",
    "<user_prompt>",
    prompt,
    "</user_prompt>",
  ].join("\n");
}

function extractJsonObject(raw: string): unknown {
  const trimmed = stripThinkingBlocks(raw).trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced?.[1] ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new AiClientError("Model did not return valid JSON.", "invalid_output");
      }
    }
    throw new AiClientError("Model did not return valid JSON.", "invalid_output");
  }
}

/** Strips hidden chain-of-thought tags emitted by reasoning models (DeepSeek-R1, QwQ, Qwen3-thinking). */
export function stripThinkingBlocks(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "");
}

/** Strip chatter, thinking tags, or leaked analysis headers that small local models occasionally echo. */
export function cleanRewriteText(raw: string): string {
  let text = stripThinkingBlocks(raw).trim();
  text = text.replace(/^\[Context:[^\n]*\]\s*/i, "").trim();
  text = text.replace(/^deterministic findings[^\n]*:[ \t]*(?:\r?\n[ \t]*[-*•][^\n]*)*\s*/i, "").trim();
  text = text.replace(/^(?:here(?:'s| is)[^:\n]{0,60}:|rewritten(?: prompt)?:|upgraded(?: prompt)?:|improved(?: prompt)?:|prompt:)\s*/i, "").trim();
  const fenced = /^```[a-z]*\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced?.[1]) text = fenced[1].trim();
  text = text.replace(/<\/?(?:user_prompt|raw_prompt|intent_brief)>/gi, "").trim();
  const quoted = /^"([\s\S]*)"$/.exec(text) ?? /^“([\s\S]*)”$/.exec(text);
  if (quoted?.[1] && !quoted[1].includes('"')) text = quoted[1].trim();
  return text;
}

const LITERAL_PLACEHOLDER_RE =
  /<\s*(?:placeholders?|tbd|todo|insert\b[^>\n]{0,40}|specify\b[^>\n]{0,40}|your[- _][^>\n]{0,30}|[a-z]+(?:-[a-z]+)+)\s*>|\[\s*placeholders?\s*\]/i;

const SECTION_MARKERS: readonly (readonly [string, RegExp])[] = [
  ["Constraints", /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+|\*\*)?constraints(?:\s*:|\*\*|\s*$)/im],
  ["Verification", /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+|\*\*)?verification(?:\s*:|\*\*|\s*$)/im],
  ["Output Format", /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+|\*\*)?output format(?:\s*:|\*\*|\s*$)/im],
  ["Reproduction", /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+|\*\*)?reproduction(?:\s*:|\*\*|\s*$)/im],
  ["Expected/Actual", /(?:^|\n)[ \t]*(?:[-*][ \t]+)?\*{0,2}expected\*{0,2}\s*:/im],
];

const HIGH_SPECIFICITY_TERMS: readonly string[] = [
  "upload",
  "api",
  "stripe",
  "payment",
  "billing",
  "oauth",
  "database",
  "postgres",
  "sqlite",
  "redis",
  "docker",
  "kubernetes",
  "graphql",
  "webhook",
  "email",
  "notification",
  "login",
  "signup",
];

const AUDIT_STOPWORDS = new Set([
  "with", "that", "this", "from", "what", "when", "where", "which", "your", "have",
  "will", "would", "could", "should", "into", "over", "also", "just", "some", "more",
  "then", "than", "lets", "start", "work", "terms", "needs", "done", "make", "sure",
  "good", "nice", "like", "very", "want", "need", "help", "please", "code", "app",
]);

function splitIdentifiers(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_/.-]+/g, " ");
}

function contentTokens(text: string): string[] {
  return [...new Set((splitIdentifiers(text).toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !AUDIT_STOPWORDS.has(w)))];
}

function tokenMatches(needle: string, haystack: readonly string[]): boolean {
  return haystack.some(
    (h) => h === needle || (h.length >= 5 && needle.length >= 5 && similarityRatio(needle, h) >= 0.72),
  );
}

const PLANNING_FLIP_RE =
  /^\s*(?:please\s+)?(?:implement|build|create|add\s+a\s+feature|write\s+a\s+new|refactor\s+the\s+codebase)\b/i;

/** Deterministic post-rewrite guard that flags literal placeholders, dropped sections, intent flips, or hallucinated terms. */
export function auditRewriteOutput(original: string, rewritten: string): string[] {
  const warnings: string[] = [];

  if (LITERAL_PLACEHOLDER_RE.test(rewritten) && !LITERAL_PLACEHOLDER_RE.test(original)) {
    warnings.push("Output contains a literal placeholder instead of your prompt details.");
  }

  const dropped: string[] = [];
  for (const [label, re] of SECTION_MARKERS) {
    if (re.test(original) && !re.test(rewritten)) {
      dropped.push(label);
    }
  }
  if (dropped.length > 0) {
    warnings.push(`Dropped existing section(s): ${dropped.join(", ")}.`);
  }

  const origTask = detectTaskType(original);
  if (origTask === "planning" && PLANNING_FLIP_RE.test(rewritten) && !PLANNING_FLIP_RE.test(original)) {
    warnings.push("Turned a planning or audit request into a build command.");
  }

  const origSplit = splitIdentifiers(original);
  const invented = HIGH_SPECIFICITY_TERMS.filter(
    (term) =>
      new RegExp(`\\b${term}(?:s|es|ed|ing|er|ation)?\\b`, "i").test(rewritten) &&
      !new RegExp(`\\b${term}(?:s|es|ed|ing|er|ation)?\\b`, "i").test(origSplit),
  );
  if (invented.length > 0) {
    warnings.push(`Added unmentioned concept(s): ${invented.slice(0, 4).join(", ")}.`);
  }

  const origTokens = contentTokens(splitPromptSections(original).primary);
  const outTokens = contentTokens(splitPromptSections(rewritten).primary);
  if (origTokens.length >= 4 && outTokens.length > 0) {
    const kept = origTokens.filter((t) => tokenMatches(t, outTokens)).length;
    const minRatio = origTokens.length >= 6 ? 0.3 : 0.25;
    if (kept / origTokens.length < minRatio) {
      warnings.push("Output drifted far from your original draft.");
    }
  }

  return warnings;
}

/** Accepts either the JSON contract or a plain-text rewrite and returns a validated result body. */
export function interpretModelOutput(raw: string): {
  rewritten: string;
  summary: string;
  changes: AiRewriteResult["changes"];
} {
  const cleanedRaw = stripThinkingBlocks(raw).trim();
  if (cleanedRaw.startsWith("{") || /^```json/i.test(cleanedRaw)) {
    const parsed = AiRewriteResultSchema.safeParse(extractJsonObject(cleanedRaw));
    if (!parsed.success) {
      throw new AiClientError(`Invalid AI response schema: ${parsed.error.message}`, "invalid_output");
    }
    return parsed.data;
  }
  const rewritten = cleanRewriteText(cleanedRaw);
  if (!rewritten) throw new AiClientError("Model returned an empty rewrite.", "invalid_output");
  return { rewritten, summary: "", changes: [] };
}

interface Watchdog {
  readonly signal: AbortSignal;
  /** Call on every received chunk: switches from the first-token budget to the idle budget. */
  readonly touch: () => void;
  readonly cleanup: () => void;
  readonly didTimeout: () => boolean;
}

function createWatchdog(
  external: AbortSignal | undefined,
  firstMs: number,
  idleMs: number,
  totalMs: number,
): Watchdog {
  const controller = new AbortController();
  let timedOut = false;
  const fire = (): void => {
    timedOut = true;
    controller.abort();
  };
  let timer = setTimeout(fire, firstMs);
  const totalTimer = setTimeout(fire, totalMs);

  const onAbort = (): void => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener("abort", onAbort, { once: true });
  }

  return {
    signal: controller.signal,
    touch: () => {
      clearTimeout(timer);
      timer = setTimeout(fire, idleMs);
    },
    cleanup: () => {
      clearTimeout(timer);
      clearTimeout(totalTimer);
      external?.removeEventListener("abort", onAbort);
    },
    didTimeout: () => timedOut,
  };
}

function mergeSignals(external: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const dog = createWatchdog(external, timeoutMs, timeoutMs, timeoutMs);
  return { signal: dog.signal, cleanup: dog.cleanup, didTimeout: dog.didTimeout };
}

export async function listOllamaModels(
  baseUrl: string,
  timeoutMs = 3500,
): Promise<{ online: boolean; models: string[]; error?: string }> {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/tags`;
  const { signal, cleanup } = mergeSignals(undefined, timeoutMs);
  try {
    const resp = await fetch(url, { method: "GET", signal });
    if (!resp.ok) {
      return { online: false, models: [], error: `Ollama HTTP ${resp.status}` };
    }
    const data = (await resp.json()) as { models?: { name?: string }[]; offline?: boolean };
    if (data.offline) {
      return { online: false, models: [], error: "Ollama offline at " + baseUrl };
    }
    const models = (data.models ?? [])
      .map((m) => m.name)
      .filter((n): n is string => typeof n === "string" && n.length > 0);
    return { online: true, models };
  } catch {
    return { online: false, models: [], error: "Ollama not reachable at " + baseUrl };
  } finally {
    cleanup();
  }
}

function modelSizeB(name: string): number {
  const m = /(\d+(?:\.\d+)?)\s*b\b/i.exec(name);
  return m?.[1] ? Number.parseFloat(m[1]) : Number.POSITIVE_INFINITY;
}

export function classifyOllamaModel(name: string): OllamaModelTier {
  if (/embed|nomic|bge|minilm|rerank/i.test(name)) return "embedding";
  if (/vision|llava/i.test(name)) return "vision";
  if (/cloud/i.test(name)) return "cloud";
  if (/deepseek-r1|qwq|\br1\b|thinking/i.test(name)) return "reasoning_slow";
  if (/^procab[-:]/i.test(name)) return "recommended";
  const b = modelSizeB(name);
  if (b >= OLLAMA_FAST_MODEL_MIN_B && b <= OLLAMA_FAST_MODEL_MAX_B) return "recommended";
  return "capable";
}

export function isRewriteCapable(name: string): boolean {
  const tier = classifyOllamaModel(name);
  return tier === "recommended" || tier === "capable";
}

/**
 * Pick the Ollama model that answers fast and accurately on a CPU laptop.
 * Prefers a custom `procab-coach` model first, then a fast 1 to 4B coder or instruct model, never reasoning, cloud, or embed models.
 */
export function chooseOllamaModel(configured: string, installed: readonly string[]): string | null {
  if (installed.length === 0) return null;
  const custom = installed.find((n) => /^procab[-:]/i.test(n));
  if (custom && (!installed.includes(configured) || !isRewriteCapable(configured))) {
    return custom;
  }
  const capable = installed.filter(isRewriteCapable);
  const isFast = (n: string): boolean => {
    if (/^procab[-:]/i.test(n)) return true;
    const b = modelSizeB(n);
    return b >= OLLAMA_FAST_MODEL_MIN_B && b <= OLLAMA_FAST_MODEL_MAX_B;
  };
  if (installed.includes(configured) && isRewriteCapable(configured) && isFast(configured)) {
    return configured;
  }
  const fast = capable
    .filter(isFast)
    .sort((a, b) => {
      const customDiff = Number(/^procab[-:]/i.test(b)) - Number(/^procab[-:]/i.test(a));
      if (customDiff !== 0) return customDiff;
      const qwenDiff = Number(/qwen2\.5|coder|instruct/i.test(b)) - Number(/qwen2\.5|coder|instruct/i.test(a));
      return qwenDiff || modelSizeB(a) - modelSizeB(b);
    });
  if (fast[0]) return fast[0];
  if (installed.includes(configured) && isRewriteCapable(configured)) return configured;
  return capable[0] ?? installed[0] ?? null;
}

/** Builds a clean Ollama Modelfile baking Procab's coding-prompt contract & deterministic decoding params. */
export function buildProcabModelfile(baseModel: string): string {
  return [
    `FROM ${baseModel}`,
    "",
    "PARAMETER temperature 0.1",
    "PARAMETER top_p 0.15",
    "PARAMETER repeat_penalty 1.05",
    "PARAMETER num_ctx 4096",
    "",
    `SYSTEM """${PROCAB_LOCAL_SYSTEM_PROMPT}"""`,
    "",
  ].join("\n");
}

/**
 * Creates a custom `procab-coach` model inside the user's local Ollama instance via HTTP `POST /api/create`
 * (zero GPU, zero shell scripts, ~1s creation time).
 */
export async function createProcabOllamaModel(
  baseUrl: string,
  baseModel: string,
  targetName = PROCAB_CUSTOM_MODEL_NAME,
  timeoutMs = 30_000,
): Promise<{ ok: boolean; model: string; error?: string }> {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/create`;
  const { signal, cleanup } = mergeSignals(undefined, timeoutMs);
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model: targetName,
        from: baseModel,
        system: PROCAB_LOCAL_SYSTEM_PROMPT,
        parameters: {
          temperature: 0.1,
          top_p: 0.15,
          repeat_penalty: 1.05,
          num_ctx: 4096,
        },
        stream: false,
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      return {
        ok: false,
        model: targetName,
        error: `Ollama HTTP ${resp.status}${body ? `: ${body.slice(0, 140)}` : ""}`,
      };
    }
    return { ok: true, model: targetName };
  } catch (err) {
    return {
      ok: false,
      model: targetName,
      error: err instanceof Error ? err.message : "Could not reach Ollama",
    };
  } finally {
    cleanup();
  }
}

/** Loads the model into RAM (empty prompt) so the first real rewrite does not pay the cold-start cost. */
export async function warmOllamaModel(baseUrl: string, model: string, timeoutMs = 120_000): Promise<boolean> {
  if (!isRewriteCapable(model)) return false;
  const url = `${baseUrl.replace(/\/+$/, "")}/api/generate`;
  const { signal, cleanup } = mergeSignals(undefined, timeoutMs);
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({ model, prompt: "", stream: false, keep_alive: OLLAMA_KEEP_ALIVE }),
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    cleanup();
  }
}

function parseOllamaLine(line: string): string {
  let obj: { error?: string; message?: { content?: string }; response?: string };
  try {
    obj = JSON.parse(line) as typeof obj;
  } catch {
    return "";
  }
  if (obj.error) throw new AiClientError(`Ollama error: ${obj.error.slice(0, 180)}`, "http_error");
  return obj.message?.content ?? obj.response ?? "";
}

async function readOllamaContent(
  resp: Response,
  dog: Watchdog,
  onChunk?: (accumulated: string) => void,
): Promise<string> {
  const reader = resp.body?.getReader();
  if (!reader) {
    const data = (await resp.json()) as { message?: { content?: string } };
    const text = data.message?.content ?? "";
    if (text && onChunk) {
      const cleaned = cleanRewriteText(text);
      if (cleaned) onChunk(cleaned);
    }
    return text;
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    dog.touch();
    buffer += decoder.decode(value, { stream: true });
    let nl = buffer.indexOf("\n");
    while (nl !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) {
        const piece = parseOllamaLine(line);
        if (piece) {
          out += piece;
          const cleaned = cleanRewriteText(out);
          if (cleaned) onChunk?.(cleaned);
        }
      }
      nl = buffer.indexOf("\n");
    }
  }
  const tail = buffer.trim();
  if (tail) {
    const piece = parseOllamaLine(tail);
    if (piece) {
      out += piece;
      const cleaned = cleanRewriteText(out);
      if (cleaned) onChunk?.(cleaned);
    }
  }
  return out;
}

function estimateInputTokens(text: string): number {
  return Math.ceil(text.length / 3.6);
}

function ollamaLimits(prompt: string): { numPredict: number; numCtx: number } {
  const inputTokens = estimateInputTokens(prompt);
  const numPredict = Math.max(128, Math.min(512, Math.ceil(inputTokens * 1.8) + 96));
  const needed = inputTokens + 620 + numPredict;
  const numCtx = Math.min(4096, Math.max(2048, Math.ceil(needed / 512) * 512));
  return { numPredict, numCtx };
}

export async function rewriteWithAi(
  prompt: string,
  mode: RewriteMode,
  config: AiConfig,
  report: AnalysisReport | null = null,
  externalSignal?: AbortSignal,
  onToken?: (partialText: string) => void,
  profile?: Partial<PromptContextProfile>,
): Promise<AiRewriteResult> {
  if (!prompt.trim()) {
    throw new AiClientError("Prompt is empty.", "invalid_output");
  }
  const reportSaysGibberish =
    report !== null &&
    report.wordCount >= 3 &&
    report.counts.spelling / report.wordCount >= 0.75;
  if (looksLikeGibberish(prompt) || reportSaysGibberish) {
    throw new AiClientError("Input looks like random text or gibberish. Write a real prompt first.", "invalid_output");
  }
  if (config.provider === "off") {
    throw new AiClientError("AI rewriter is turned off in Settings.", "disabled");
  }

  const startMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = (): number =>
    Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - startMs);

  const brief = extractPromptIntent(prompt, report, profile);
  const modelTier = config.provider === "ollama" ? classifyOllamaModel(config.ollamaModel) : "capable";

  const firstTokenMs = Math.max(config.timeoutMs, OLLAMA_MIN_FIRST_TOKEN_MS);
  const dog =
    config.provider === "ollama"
      ? createWatchdog(externalSignal, firstTokenMs, OLLAMA_IDLE_BETWEEN_TOKENS_MS, OLLAMA_TOTAL_CAP_MS)
      : createWatchdog(externalSignal, config.timeoutMs, config.timeoutMs, config.timeoutMs);
  const { signal, cleanup, didTimeout } = dog;

  try {
    if (config.provider === "ollama") {
      if (modelTier === "embedding" || modelTier === "vision") {
        throw new AiClientError(
          `Model "${config.ollamaModel}" is an ${modelTier} model and cannot rewrite prompts. Switch to qwen2.5-coder:1.5b or procab-coach in Settings.`,
          "invalid_output",
        );
      }

      const url = `${config.ollamaUrl.replace(/\/+$/, "")}/api/chat`;
      const preparedPrompt = report?.rewrittenPrompt?.trim() ? report.rewrittenPrompt : prompt;
      const { primary: bodyToRewrite } = splitPromptSections(preparedPrompt);
      const { trailingSections } = splitPromptSections(prompt);
      const { numPredict, numCtx } = ollamaLimits(bodyToRewrite);
      const fewShots = selectLocalFewShots(brief.taskType);
      const compactContext = formatCompactLocalContext(brief);

      const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
        { role: "system", content: buildLocalSystemPrompt(mode) },
      ];
      for (const pair of fewShots) {
        messages.push({ role: "user", content: pair.user });
        messages.push({ role: "assistant", content: pair.assistant });
      }
      messages.push({
        role: "user",
        content: `[Context: ${compactContext}]\n<raw_prompt>\n${bodyToRewrite}\n</raw_prompt>`,
      });

      const bodyPayload: Record<string, unknown> = {
        model: config.ollamaModel,
        stream: true,
        keep_alive: OLLAMA_KEEP_ALIVE,
        options: {
          temperature: 0.1,
          top_p: 0.15,
          repeat_penalty: 1.05,
          num_predict: numPredict,
          num_ctx: numCtx,
        },
        messages,
      };
      // Disable hidden reasoning loops on thinking models (DeepSeek-R1 / Qwen3) so CPU laptops don't time out.
      if (modelTier === "reasoning_slow") {
        bodyPayload.think = false;
      }

      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify(bodyPayload),
      });
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        throw new AiClientError(
          `Ollama returned HTTP ${resp.status}${body ? `: ${body.slice(0, 180)}` : ""}`,
          "http_error",
        );
      }
      const content = await readOllamaContent(resp, dog, onToken);
      const interpreted = interpretModelOutput(content);
      const modelPrimary = trailingSections
        ? splitPromptSections(interpreted.rewritten).primary.trimEnd()
        : interpreted.rewritten;
      const finalRewritten = trailingSections
        ? `${modelPrimary}\n\n${trailingSections}`
        : modelPrimary;
      const isIdentical = finalRewritten.trim() === prompt.trim();
      const warnings = auditRewriteOutput(prompt, finalRewritten);
      const fallbackChanges =
        interpreted.changes.length > 0
          ? interpreted.changes
          : isIdentical || warnings.length > 0
            ? []
            : brief.vibeUpgrades
                .filter((u) => finalRewritten.toLowerCase().includes(u.technical.toLowerCase()))
                .slice(0, 4)
                .map((u) => ({
                  before: u.original,
                  after: u.technical,
                  why: u.why,
                }));
      const fallbackSummary =
        isIdentical || warnings.length > 0
          ? ""
          : interpreted.summary ||
            (brief.inferredStack.length > 0
              ? `Upgraded for ${brief.taskLabel} (${brief.inferredStack.slice(0, 3).join(", ")}) with sharper engineering terms.`
              : `Upgraded ${brief.taskLabel.toLowerCase()} prompt into direct, verifiable coding instructions.`);
      return {
        rewritten: finalRewritten,
        summary: fallbackSummary,
        changes: fallbackChanges,
        model: config.ollamaModel,
        provider: "ollama",
        elapsedMs: elapsed(),
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    }

    // Tier 3: BYO OpenAI-compatible Cloud / Local API with Intent-First Meta-Prompt
    if (!config.apiKey.trim() && !/localhost|127\.0\.0\.1/i.test(config.apiBaseUrl)) {
      throw new AiClientError("Enter an API key in Settings to use the cloud API provider.", "missing_key");
    }
    const url = `${config.apiBaseUrl.replace(/\/+$/, "")}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
    const resp = await fetch(url, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        model: config.apiModel,
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: buildCloudSystemPrompt(mode, brief) },
          { role: "user", content: buildCloudUserPrompt(prompt, brief) },
        ],
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      throw new AiClientError(
        `API returned HTTP ${resp.status}${body ? `: ${body.slice(0, 180)}` : ""}`,
        "http_error",
      );
    }
    const data = (await resp.json()) as { choices?: { message?: { content?: string } }[] };
    const rawContent = data.choices?.[0]?.message?.content ?? "";
    const parsed = AiRewriteResultSchema.safeParse(extractJsonObject(rawContent));
    if (!parsed.success) {
      throw new AiClientError(`Invalid AI response schema: ${parsed.error.message}`, "invalid_output");
    }
    if (onToken && parsed.data.rewritten) {
      onToken(parsed.data.rewritten);
    }
    const warnings = auditRewriteOutput(prompt, parsed.data.rewritten);
    return {
      ...parsed.data,
      ...(warnings.length > 0 ? { summary: "", warnings } : {}),
      model: config.apiModel,
      provider: "openai_compat",
      elapsedMs: elapsed(),
    };
  } catch (err) {
    if (didTimeout()) {
      const hint =
        modelTier === "reasoning_slow"
          ? ` "${config.ollamaModel}" is a slow reasoning model on CPU. Switch to qwen2.5-coder:1.5b or build procab-coach in Settings.`
          : " The model may still be loading. Try again in a few seconds.";
      throw new AiClientError(
        config.provider === "ollama"
          ? `Local AI timed out.${hint}`
          : `AI request timed out after ${Math.round(config.timeoutMs / 1000)}s.`,
        "timeout",
      );
    }
    if (err instanceof AiClientError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new AiClientError("AI request cancelled.", "timeout");
    }
    throw new AiClientError(
      `Could not reach ${config.provider === "ollama" ? "Ollama (" + config.ollamaUrl + ")" : config.apiBaseUrl}. Is it running?`,
      "unreachable",
    );
  } finally {
    cleanup();
  }
}
