import {
  AiRewriteResultSchema,
  type AiConfig,
  type AiRewriteResult,
  type AnalysisReport,
  type RewriteMode,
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

/** First-token budget covers a cold model load + prompt evaluation on CPU. */
const OLLAMA_MIN_FIRST_TOKEN_MS = 45_000;
const OLLAMA_IDLE_BETWEEN_TOKENS_MS = 20_000;
const OLLAMA_TOTAL_CAP_MS = 150_000;
const OLLAMA_KEEP_ALIVE = "30m";
const OLLAMA_FAST_MODEL_MAX_B = 4;
const OLLAMA_FAST_MODEL_MIN_B = 1;

const MODE_INSTRUCTIONS: Readonly<Record<RewriteMode, string>> = {
  surgical:
    "Make the minimal necessary edits to replace vague wording with exact engineering vocabulary, cut polite filler, and preserve the user's original voice and intent.",
  concise:
    "Compress the prompt aggressively into sharp imperative phrasing with zero filler while preserving every technical requirement.",
  structured_md:
    "Rewrite into crisp Markdown sections: ### Task, ### Constraints (positive framing + Non-goals), ### Verification, ### Output Format. Only invent placeholder markers like <specify> where critical info is missing.",
  structured_xml:
    "Rewrite into clean XML tags optimized for Claude/frontier models: <task>, <constraints>, <verification>, <output_format>. Only add <specify> placeholders for missing critical facts.",
  spec:
    "Expand into a tight engineering mini-specification with Goal, Requirements (quantified where needed), Constraints/Non-goals, and Acceptance Criteria.",
};

/** Full JSON contract for capable models (cloud / OpenAI-compatible). */
function buildJsonSystemPrompt(mode: RewriteMode): string {
  return [
    "You are Procab, an expert technical editor specializing in optimal AI coding prompts.",
    "Rules:",
    "1. Preserve every fenced code block, inline `code`, file path, symbol name, and URL verbatim.",
    "2. Prefer direct imperative verbs, positive framing ('Use X' over 'Don't do Y'), and exact software engineering terminology.",
    "3. Cut polite fluff and hedging ('please', 'maybe', 'try to', 'robust', 'etc.'). Fix spelling mistakes.",
    "4. Do NOT answer the prompt itself — only rewrite it.",
    `5. Mode: ${MODE_INSTRUCTIONS[mode]}`,
    "6. Respond strictly as JSON matching:",
    '{"rewritten":"string","summary":"short 1-line summary","changes":[{"before":"phrase","after":"replacement","why":"brief reason"}]}',
  ].join("\n");
}

/** Ultra-compact plain-text contract: keeps CPU prompt-eval fast and prevents 1–3B models from echoing meta-instructions. */
function buildPlainSystemPrompt(mode: RewriteMode): string {
  return [
    "Rewrite the user's AI coding prompt. Output ONLY the rewritten prompt — no labels, bullets, quotes, or commentary.",
    "Fix spelling, cut filler, use exact engineering terms, and keep code/paths/URLs verbatim. Never answer the prompt.",
    `Mode: ${MODE_INSTRUCTIONS[mode]}`,
  ].join("\n");
}

function buildUserPrompt(prompt: string, report: AnalysisReport | null, maxHints: number): string {
  const hints: string[] = [];
  if (report && report.diagnostics.length > 0) {
    const lines = report.diagnostics
      .filter((d) => d.category === "vocab" || d.category === "ambiguous" || d.category === "spelling")
      .slice(0, maxHints)
      .map((d) => {
        const top = d.suggestions[0]?.label ?? "";
        const contrast = d.contrast && d.category !== "spelling" ? ` (${d.contrast})` : "";
        return `- "${d.original}" -> ${top}${contrast}`;
      });
    if (lines.length > 0) {
      hints.push("Deterministic findings (apply where correct):\n" + lines.join("\n"));
    }
  }
  return [hints.join("\n\n"), "<user_prompt>", prompt, "</user_prompt>"].filter(Boolean).join("\n\n");
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  // Strip optional ```json ... ``` fences emitted by some OpenAI-compatible models.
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

/** Strip chatter or leaked analysis headers that small local models occasionally echo. */
export function cleanRewriteText(raw: string): string {
  let text = raw.trim();
  // Strip any echoed "Deterministic findings (...):\n- ...\n" block emitted before the real prompt.
  text = text.replace(/^deterministic findings[^\n]*:[ \t]*(?:\r?\n[ \t]*[-*•][^\n]*)*\s*/i, "").trim();
  text = text.replace(/^(?:here(?:'s| is)[^:\n]{0,60}:|rewritten(?: prompt)?:|improved(?: prompt)?:|prompt:)\s*/i, "").trim();
  const fenced = /^```[a-z]*\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced?.[1]) text = fenced[1].trim();
  text = text.replace(/<\/?user_prompt>/gi, "").trim();
  const quoted = /^"([\s\S]*)"$/.exec(text) ?? /^“([\s\S]*)”$/.exec(text);
  if (quoted?.[1] && !quoted[1].includes('"')) text = quoted[1].trim();
  return text;
}

/** Accepts either the JSON contract or a plain-text rewrite and returns a validated result body. */
export function interpretModelOutput(raw: string): { rewritten: string; summary: string; changes: AiRewriteResult["changes"] } {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") || /^```json/i.test(trimmed)) {
    const parsed = AiRewriteResultSchema.safeParse(extractJsonObject(trimmed));
    if (!parsed.success) {
      throw new AiClientError(`Invalid AI response schema: ${parsed.error.message}`, "invalid_output");
    }
    return parsed.data;
  }
  const rewritten = cleanRewriteText(trimmed);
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

function isRewriteCapable(name: string): boolean {
  return !/cloud|embed|nomic|bge|minilm|rerank|deepseek-r1|qwq|\br1\b|vision|llava/i.test(name);
}

/**
 * Pick the Ollama model that actually answers fast on a CPU laptop.
 * Keeps a configured small model, otherwise prefers the smallest capable 1–4B model, otherwise any capable model.
 */
export function chooseOllamaModel(configured: string, installed: readonly string[]): string | null {
  if (installed.length === 0) return null;
  const capable = installed.filter(isRewriteCapable);
  const isFast = (n: string): boolean => {
    const b = modelSizeB(n);
    return b >= OLLAMA_FAST_MODEL_MIN_B && b <= OLLAMA_FAST_MODEL_MAX_B;
  };
  if (installed.includes(configured) && isRewriteCapable(configured) && modelSizeB(configured) <= OLLAMA_FAST_MODEL_MAX_B) {
    return configured;
  }
  const fast = capable
    .filter(isFast)
    .sort((a, b) => {
      const qwenDiff = Number(/qwen2\.5|coder|instruct/i.test(b)) - Number(/qwen2\.5|coder|instruct/i.test(a));
      return qwenDiff || modelSizeB(a) - modelSizeB(b);
    });
  if (fast[0]) return fast[0];
  if (installed.includes(configured) && isRewriteCapable(configured)) return configured;
  return capable[0] ?? installed[0] ?? null;
}

/** Loads the model into RAM (empty prompt) so the first real rewrite does not pay the cold-start cost. */
export async function warmOllamaModel(baseUrl: string, model: string, timeoutMs = 120_000): Promise<boolean> {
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
    if (text && onChunk) onChunk(cleanRewriteText(text));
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
          onChunk?.(cleanRewriteText(out));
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
      onChunk?.(cleanRewriteText(out));
    }
  }
  return out;
}

function estimateInputTokens(text: string): number {
  return Math.ceil(text.length / 3.6);
}

function ollamaLimits(prompt: string): { numPredict: number; numCtx: number } {
  const inputTokens = estimateInputTokens(prompt);
  const numPredict = Math.max(96, Math.min(512, Math.ceil(inputTokens * 1.5) + 64));
  const needed = inputTokens + 260 + numPredict;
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
): Promise<AiRewriteResult> {
  if (!prompt.trim()) {
    throw new AiClientError("Prompt is empty.", "invalid_output");
  }
  if (config.provider === "off") {
    throw new AiClientError("AI rewriter is turned off in Settings.", "disabled");
  }

  const startMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = (): number =>
    Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - startMs);

  const firstTokenMs = Math.max(config.timeoutMs, OLLAMA_MIN_FIRST_TOKEN_MS);
  const dog =
    config.provider === "ollama"
      ? createWatchdog(externalSignal, firstTokenMs, OLLAMA_IDLE_BETWEEN_TOKENS_MS, OLLAMA_TOTAL_CAP_MS)
      : createWatchdog(externalSignal, config.timeoutMs, config.timeoutMs, config.timeoutMs);
  const { signal, cleanup, didTimeout } = dog;

  try {
    if (config.provider === "ollama") {
      const url = `${config.ollamaUrl.replace(/\/+$/, "")}/api/chat`;
      const { numPredict, numCtx } = ollamaLimits(prompt);
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          model: config.ollamaModel,
          stream: true,
          keep_alive: OLLAMA_KEEP_ALIVE,
          options: { temperature: 0.2, num_predict: numPredict, num_ctx: numCtx },
          messages: [
            { role: "system", content: buildPlainSystemPrompt(mode) },
            // Omit deterministic hint lists for small local models: avoids prompt-echo leaks and cuts CPU eval time.
            { role: "user", content: `<user_prompt>\n${prompt}\n</user_prompt>` },
          ],
        }),
      });
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        throw new AiClientError(
          `Ollama returned HTTP ${resp.status}${body ? `: ${body.slice(0, 180)}` : ""}`,
          "http_error",
        );
      }
      const content = await readOllamaContent(resp, dog, onToken);
      return {
        ...interpretModelOutput(content),
        model: config.ollamaModel,
        provider: "ollama",
        elapsedMs: elapsed(),
      };
    }

    // Tier 3: Optional BYO OpenAI-compatible API
    if (!config.apiKey.trim()) {
      throw new AiClientError("Enter an API key in Settings to use the cloud API provider.", "missing_key");
    }
    const url = `${config.apiBaseUrl.replace(/\/+$/, "")}/chat/completions`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      signal,
      body: JSON.stringify({
        model: config.apiModel,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: buildJsonSystemPrompt(mode) },
          { role: "user", content: buildUserPrompt(prompt, report, 12) },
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
    return {
      ...parsed.data,
      model: config.apiModel,
      provider: "openai_compat",
      elapsedMs: elapsed(),
    };
  } catch (err) {
    if (didTimeout()) {
      throw new AiClientError(
        config.provider === "ollama"
          ? "Local AI timed out. The model may still be loading — try again in a few seconds."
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
