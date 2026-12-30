import { isOverlappingMasked, type TextRange } from "./mask";
import type { DiagnosticCategory, DiagnosticSeverity, PromptDiagnostic, SuggestionOption } from "./types";

interface RegexRule {
  readonly ruleId: string;
  readonly pattern: RegExp;
  readonly category: Exclude<DiagnosticCategory, "vocab" | "strength">;
  readonly severity: Exclude<DiagnosticSeverity, "positive">;
  readonly title: string;
  readonly message: string;
  readonly suggestions: readonly SuggestionOption[];
  readonly contrast?: string;
  readonly score: number;
  readonly onlySentenceStart?: boolean;
  readonly skipIfFollowedByNumber?: boolean;
  readonly skipIfContainsInstead?: boolean;
  readonly deleteCleanupSpace?: boolean;
}

const replaceOpt = (label: string, replacement: string, detail = ""): SuggestionOption => ({
  label,
  replacement,
  detail,
  kind: "replace",
});

const deleteOpt = (label = "Remove filler", detail = "Tightens prompt and sharpens focus."): SuggestionOption => ({
  label,
  replacement: "",
  detail,
  kind: "delete",
});

const hintOpt = (label: string, detail: string): SuggestionOption => ({
  label,
  replacement: "",
  detail,
  kind: "hint",
});

const FILLER_RULES: readonly RegexRule[] = [
  {
    ruleId: "polite-opener",
    pattern: /\b(?:hey(?:\s+there)?|hi(?:\s+there)?|hello)[,!.\s]+(?:can you|could you|would you|please)?\s*/gi,
    category: "filler",
    severity: "info",
    title: "Conversational opener",
    message: "Greetings add zero task signal to coding agents. Lead directly with an imperative verb.",
    suggestions: [deleteOpt("Cut greeting", "Jump straight to the command (e.g., 'Refactor…', 'Fix…').")],
    score: 76,
    onlySentenceStart: true,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "polite-wrapper",
    pattern:
      /\b(?:would you mind|could you please|can you please|would you please|could you be so kind as to|i was wondering if you could|is it possible (?:for you )?to|do you think you could|can you|could you|would you|please help me|help me to|i need you to|i want you to)\s+/gi,
    category: "filler",
    severity: "info",
    title: "Indirect / polite wrapper",
    message: "Direct imperatives ('Write…', 'Refactor…', 'Diagnose…') activate instruction-following cleanly and save tokens.",
    suggestions: [deleteOpt("Use direct imperative", "Removes indirect framing so the sentence leads with the verb.")],
    contrast: "Imperative commands match or outperform polite phrasing on technical tasks (Mind Your Tone, 2025).",
    score: 78,
    onlySentenceStart: true,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "filler-please",
    pattern: /\bplease\b\s*/gi,
    category: "filler",
    severity: "info",
    title: "Optional filler word",
    message: "Polite padding isn't needed for coding agents; trimming it keeps prompts crisp and high-signal.",
    suggestions: [deleteOpt("Remove 'please'")],
    score: 55,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "hedge-phrase",
    pattern:
      /\b(?:try your best to|if possible|if it's not too hard|if you don't mind|hopefully|maybe|perhaps|sort of|kind of|somewhat|basically|actually|literally|honestly|in general|for the most part|more or less|ideally)\b/gi,
    category: "filler",
    severity: "warning",
    title: "Hedging weakens instruction",
    message: "Hedging signals that compliance is optional, producing inconsistent or incomplete output.",
    suggestions: [
      deleteOpt("Remove hedge", "Commit to a clear requirement."),
      replaceOpt("Make mandatory: 'must'", "must", "Explicitly marks a hard requirement."),
    ],
    contrast: "Move truly optional ideas into a separate 'Nice-to-have:' line instead of hedging core asks.",
    score: 82,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "filler-try-to",
    pattern: /\btry to\s+/gi,
    category: "filler",
    severity: "warning",
    title: "Weakened action ('try to')",
    message: "'Try to' sounds optional. State the direct requirement or specify the fallback when infeasible.",
    suggestions: [deleteOpt("Drop 'try to'", "Lead directly with the verb.")],
    score: 74,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "filler-conversational-lead",
    pattern: /\b(?:ok(?:ay)?,?\s+so|alright,?\s+so|so\s+basically|well,?\s+so)\s+/gi,
    category: "filler",
    severity: "info",
    title: "Conversational lead-in",
    message: "Lead-ins like 'ok so' add zero technical signal. Remove them so the prompt opens with the task.",
    suggestions: [deleteOpt("Remove lead-in", "Jump straight to the goal or verb.")],
    score: 79,
    onlySentenceStart: true,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "filler-going-to",
    pattern: /\b(?:we are|i am|we're|i'm)\s+going to\s+/gi,
    category: "filler",
    severity: "info",
    title: "Indirect phrasing ('going to')",
    message: "Direct imperatives ('Build…', 'Recommend…') are shorter and clearer than 'we are going to…'.",
    suggestions: [deleteOpt("Cut filler", "Leads directly with the action verb.")],
    score: 70,
    deleteCleanupSpace: true,
  },
  {
    ruleId: "filler-just",
    pattern: /\b(?:just|simply)\s+/gi,
    category: "filler",
    severity: "info",
    title: "Minimizer filler",
    message: "'Just' / 'simply' often hides real complexity and adds no actionable detail.",
    suggestions: [deleteOpt("Remove filler")],
    score: 58,
    deleteCleanupSpace: true,
  },
];

const AMBIGUOUS_RULES: readonly RegexRule[] = [
  {
    ruleId: "ambig-robust",
    pattern: /\brobust\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Subjective buzzword: 'robust'",
    message: "'Robust' leaves failure behavior unspecified. Name exact faults and how code must react.",
    suggestions: [
      replaceOpt("Explicit error handling", "fault-tolerant with explicit error handling, timeouts, and fallbacks"),
      replaceOpt("Retry + backoff", "resilient with capped exponential backoff, jitter, and timeouts"),
      replaceOpt("Validation + tests", "strictly validated at the boundary with edge-case unit tests"),
    ],
    contrast: "Name the fault: timeout, malformed UTF-8, partial write, or duplicate event.",
    score: 86,
  },
  {
    ruleId: "ambig-scalable",
    pattern: /\bscalable\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Unquantified requirement: 'scalable'",
    message: "Specify the load axis (req/s, concurrent users, rows, file size) so design isn't over- or under-built.",
    suggestions: [
      replaceOpt("Stateless horizontal", "stateless and horizontally scalable (target: 500 req/s)"),
      replaceOpt("Indexed / bounded", "bounded in memory with O(log N) indexed queries (target: 1M rows)"),
      hintOpt("Add concrete target", "State expected users, rows, payload size, or throughput."),
    ],
    score: 85,
  },
  {
    ruleId: "ambig-fast",
    pattern: /\b(?:super fast|blazingly fast|fast|faster|quickly|speedy|performant)\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Unquantified performance term",
    message: "Subjective speed words omit which metric matters (latency, throughput, startup, memory).",
    suggestions: [
      replaceOpt("Target p95 latency", "under 200ms p95 latency"),
      replaceOpt("Profile first", "profiled on the hot path with before/after benchmarks"),
      replaceOpt("O(N) / low alloc", "O(N) time with minimal allocations"),
    ],
    contrast: "Specify latency (ms), throughput (ops/s), startup time, or peak RAM.",
    score: 82,
    skipIfFollowedByNumber: true,
  },
  {
    ruleId: "ambig-easy",
    pattern: /\b(?:easy to use|user-friendly|intuitive|simple and clean|seamless(?:ly)?)\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Subjective UX/design word",
    message: "Translate polish adjectives into observable criteria (click count, keyboard nav, defaults, error copy).",
    suggestions: [
      replaceOpt("Observable UX", "keyboard-accessible with inline validation and sensible defaults"),
      replaceOpt("Minimal steps", "completable in 2–3 steps with zero extra config"),
    ],
    score: 80,
  },
  {
    ruleId: "ambig-clean",
    pattern: /\b(?:clean code|clean|proper|properly|appropriately)\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Vague quality modifier",
    message: "Replace subjective quality words with verifiable engineering rules (guard clauses, strict types, minimal diff).",
    suggestions: [
      replaceOpt("Explicit criteria", "explicit with concrete, verifiable criteria"),
      replaceOpt("Behavior-preserving", "idiomatic and behavior-preserving with zero dead code"),
      replaceOpt("Guard clauses + pure", "readable with guard clauses, pure helpers, and strict types"),
    ],
    contrast: "Use rules a linter, compiler, or test suite can verify.",
    score: 72,
  },
  {
    ruleId: "ambig-handle",
    pattern: /\bhandle\b/gi,
    category: "ambiguous",
    severity: "info",
    title: "Catch-all verb: 'handle'",
    message: "'Handle' hides the reaction — reject, retry, log, sanitize, paginate, or fall back?",
    suggestions: [
      replaceOpt("Validate & reject", "validate and reject with a typed error"),
      replaceOpt("Catch & recover", "catch, log with context, and fall back to"),
      replaceOpt("Process safely", "process idempotently"),
    ],
    score: 68,
  },
  {
    ruleId: "ambig-etc",
    pattern: /\b(?:etc\.?|and so on|and more|and stuff|things like that|whatever else)\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Open-ended placeholder",
    message: "'etc.' forces the model to guess missing items or silently drop cases you expected.",
    suggestions: [
      hintOpt("Enumerate explicitly", "List the exact items required, or define an extensibility contract."),
      deleteOpt("Drop open-ended tail"),
    ],
    contrast: "Closed lists yield complete, testable implementations.",
    score: 88,
  },
  {
    ruleId: "ambig-stuff-things",
    pattern: /\b(?:stuff|things|something|somehow|some kind of)\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Placeholder noun/adverb",
    message: "Replace placeholders with the exact artifact name (payload, SQL table, hook, flag, invariant, test).",
    suggestions: [hintOpt("Name exact artifact", "Specify the module, type, schema, CLI flag, or error class.")],
    score: 84,
  },
  {
    ruleId: "ambig-quantifier",
    pattern: /\b(?:a few|several|some|many|lots of|a lot of|bunch of|tons of)\b/gi,
    category: "ambiguous",
    severity: "info",
    title: "Unquantified amount",
    message: "Exact bounds ('3 tests', 'max 100 items', '10 MB cap') remove guesswork.",
    suggestions: [
      replaceOpt("Exact count (3)", "3"),
      replaceOpt("Bounded cap", "up to 100"),
      hintOpt("Pick a number", "State min/max count, size, or limit."),
    ],
    score: 64,
  },
  {
    ruleId: "ambig-redundant-doublet",
    pattern: /\b(?:recommend or suggest|suggest or recommend)\b/gi,
    category: "ambiguous",
    severity: "info",
    title: "Redundant phrase",
    message: "'recommend' and 'suggest' overlap. Pick one crisp verb.",
    suggestions: [
      replaceOpt("Use 'recommend'", "recommend"),
      replaceOpt("Use 'suggest'", "suggest"),
    ],
    score: 62,
  },
  {
    ruleId: "ambig-modern",
    pattern: /\b(?:modern|best practices|production[- ]ready|enterprise[- ]grade)\b/gi,
    category: "ambiguous",
    severity: "warning",
    title: "Buzzword lacks checklist",
    message: "Replace broad labels like 'production-ready' with concrete requirements (strict types, tests, timeouts, structured logs).",
    suggestions: [
      replaceOpt("Concrete bar", "strictly typed, validated, tested, with timeouts and clear errors"),
      replaceOpt("Zero-dep + tested", "stdlib-only with error handling and unit tests"),
    ],
    contrast: "One concrete checklist beats ten aspirational adjectives.",
    score: 83,
  },
];

const STRUCTURE_RULES: readonly RegexRule[] = [
  {
    ruleId: "struct-negative-only",
    pattern: /\b(?:don't|do not|never|avoid)\s+(?:use|write|add|make|do|return|create|put)\s+[^.!?\n,;]{3,48}/gi,
    category: "structure",
    severity: "warning",
    title: "Negative-only constraint",
    message: "LLMs follow positive targets ('Use X instead') far more reliably than bare prohibitions ('Don't do Y').",
    suggestions: [
      hintOpt("Pair with positive target", "Add 'instead, use [exact alternative]' so the model knows what to emit."),
      hintOpt("Add the 'why'", "Briefly explain the reason so the rule generalizes."),
    ],
    contrast: "Compare 'don't use global state' vs 'keep state local inside pure functions'.",
    score: 77,
    skipIfContainsInstead: true,
  },
  {
    ruleId: "struct-weak-modal",
    pattern: /\b(?:should|might|could)\b/gi,
    category: "structure",
    severity: "info",
    title: "Weak requirement verb",
    message: "'should' / 'might' sound optional. Use 'must' for mandatory rules or move optional asks to 'Optional:'.",
    suggestions: [replaceOpt("Make mandatory: 'must'", "must", "Clearly marks a non-negotiable requirement.")],
    score: 62,
  },
  {
    ruleId: "struct-bare-pronoun-ask",
    pattern: /^\s*(?:fix|update|change|refactor|optimize|explain|check)\s+(?:this|it|that)\b(?:\s*[.!?,]|$)/gim,
    category: "structure",
    severity: "error",
    title: "Underspecified target & goal",
    message: "Opening with 'fix this' / 'update it' omits target symbol, failure symptom, expected behavior, and scope.",
    suggestions: [hintOpt("Include 4 parts", "[Target file/fn] + [Symptom] + [Expected behavior] + [Constraint/Test]")],
    score: 94,
    onlySentenceStart: true,
  },
  {
    ruleId: "struct-passive-voice",
    pattern: /\b(?:needs to be|has to be|should be|must be|is supposed to be)\s+\w+(?:ed|en)\b/gi,
    category: "structure",
    severity: "info",
    title: "Passive phrasing",
    message: "Active imperative voice ('Validate inputs before saving') is shorter, clearer, and unambiguous.",
    suggestions: [hintOpt("Rewrite active", "Lead directly with the verb + object.")],
    score: 60,
  },
];

const ALL_RULES: readonly RegexRule[] = [...FILLER_RULES, ...AMBIGUOUS_RULES, ...STRUCTURE_RULES];
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+|\n+/;
const WORD_RE = /[A-Za-z0-9_'-]+/g;

function isSentenceStart(text: string, pos: number): boolean {
  if (pos === 0) return true;
  const prefix = text.slice(0, pos).trimEnd();
  if (!prefix) return true;
  const last = prefix[prefix.length - 1] ?? "";
  return ".!?\n:;-".includes(last);
}

function hasPositivePairing(text: string, start: number, end: number): boolean {
  const window = text.slice(start, Math.min(text.length, end + 64)).toLowerCase();
  return ["instead", "use ", "prefer ", "rather than", "because "].some((cue) => window.includes(cue));
}

function isFollowedByQuantifier(text: string, end: number): boolean {
  const tail = text.slice(end, Math.min(text.length, end + 30)).toLowerCase();
  return /\b\d+\s*(?:ms|s|sec|seconds|kb|mb|gb|req\/s|rps|fps|x|%)\b|<|<=|under\s+\d+/.test(tail);
}

export function runInlineLintRules(
  text: string,
  masked: readonly TextRange[],
  maxRunonWords = 38,
): PromptDiagnostic[] {
  const diagnostics: PromptDiagnostic[] = [];
  let counter = 0;

  for (const rule of ALL_RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(text)) !== null) {
      const ms = match.index;
      const me = ms + match[0].length;
      if (!match[0].trim()) continue;
      if (isOverlappingMasked(ms, me, masked)) continue;
      if (rule.onlySentenceStart && !isSentenceStart(text, ms)) continue;
      if (rule.skipIfFollowedByNumber && isFollowedByQuantifier(text, me)) continue;
      if (rule.skipIfContainsInstead && hasPositivePairing(text, ms, me)) continue;

      let displayEnd = me;
      if (!rule.deleteCleanupSpace) {
        while (displayEnd > ms && /\s/.test(text[displayEnd - 1] ?? "")) displayEnd -= 1;
      } else if (displayEnd < text.length && ".,!?;:\n".includes(text[displayEnd] ?? "")) {
        while (displayEnd > ms && /\s/.test(text[displayEnd - 1] ?? "")) displayEnd -= 1;
      }

      const nextCh = text[displayEnd] ?? "";
      const shouldCapNext =
        Boolean(rule.onlySentenceStart && rule.deleteCleanupSpace && nextCh >= "a" && nextCh <= "z");

      const suggestions = shouldCapNext
        ? rule.suggestions.map((s) => (s.kind === "delete" ? { ...s, capitalizeNext: true } : s))
        : rule.suggestions;

      counter += 1;
      diagnostics.push({
        id: `lint-${rule.ruleId}-${counter}`,
        start: ms,
        end: displayEnd,
        original: text.slice(ms, displayEnd),
        category: rule.category,
        severity: rule.severity,
        ruleId: rule.ruleId,
        title: rule.title,
        message: rule.message,
        suggestions,
        contrast: rule.contrast ?? "",
        exampleBefore: "",
        exampleAfter: "",
        score: rule.score,
      });
    }
  }

  // Flag overly dense run-on sentences ("Lost in the Middle" risk).
  let searchFrom = 0;
  for (const chunk of text.split(SENTENCE_SPLIT_RE)) {
    if (!chunk) continue;
    const idx = text.indexOf(chunk, searchFrom);
    if (idx === -1) continue;
    searchFrom = idx + chunk.length;

    const trimmedStartLen = chunk.length - chunk.trimStart().length;
    const stripped = chunk.trim();
    if (!stripped || stripped.startsWith("-") || stripped.startsWith("*") || stripped.startsWith("#")) continue;
    if (isOverlappingMasked(idx, idx + chunk.length, masked)) continue;

    const words = stripped.match(WORD_RE) ?? [];
    if (words.length <= maxRunonWords) continue;

    // Anchor run-on warning near the trailing words so it never swallows leading red filler marks.
    const trimmedEndLen = chunk.trimEnd().length;
    const chunkEnd = idx + trimmedEndLen;
    const wordsArr = [...stripped.matchAll(WORD_RE)];
    const tailAnchorWord = wordsArr[Math.max(0, wordsArr.length - 2)];
    const leadStart = tailAnchorWord ? idx + trimmedStartLen + (tailAnchorWord.index ?? 0) : Math.max(idx, chunkEnd - 24);
    const leadEnd = chunkEnd;
    if (leadStart >= leadEnd || isOverlappingMasked(leadStart, leadEnd, masked)) continue;

    counter += 1;
    diagnostics.push({
      id: `lint-runon-${counter}`,
      start: leadStart,
      end: leadEnd,
      original: text.slice(leadStart, leadEnd),
      category: "structure",
      severity: "warning",
      ruleId: "struct-runon-sentence",
      title: `Long run-on sentence (${words.length} words)`,
      message: "Dense multi-clause sentences bury constraints ('Lost in the Middle'). Split into short imperative bullets.",
      suggestions: [
        {
          label: "Split & Structure (MD)",
          replacement: "",
          detail: "Transforms the prompt into Task / Constraints / Verification sections.",
          kind: "replace",
          action: "structure_md",
        },
        {
          label: "Wrap XML Tags",
          replacement: "",
          detail: "Wraps the prompt in <task> / <constraints> / <verification> tags for Claude.",
          kind: "replace",
          action: "structure_xml",
        },
      ],
      contrast: "Aim for 12–25 words per sentence or one constraint per bullet.",
      exampleBefore: "",
      exampleAfter: "",
      score: 79,
    });
  }

  return diagnostics;
}
