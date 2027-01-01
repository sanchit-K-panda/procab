import { runInlineLintRules } from "./lintRules";
import {
  blankMaskedRanges,
  escapeRegExp,
  findMaskedRanges,
  TOKEN_RE,
  tokenizeUnmasked,
} from "./mask";
import { cleanReplacementTerm, lightStem, matchCase, normalizeToken, similarityRatio } from "./stem";
import { buildSpellingDiagnostics, type SpellChecker } from "./spell";
import type {
  AnalysisReport,
  AnalyzeOptions,
  DiagnosticCategory,
  DocCheck,
  DomainScore,
  PromptDiagnostic,
  SuggestionOption,
  TaskType,
  VocabEntry,
} from "./types";

interface TrieHit {
  readonly entryId: string;
  readonly rawTrigger: string;
}

interface TrieNode {
  readonly children: Map<string, TrieNode>;
  readonly hits: TrieHit[];
}

interface FuzzyPhrase {
  readonly normPhrase: string;
  readonly entryId: string;
  readonly rawTrigger: string;
  readonly tokenLen: number;
}

const FUZZY_STOPWORDS = new Set([
  "a", "an", "the", "to", "of", "in", "on", "at", "for", "and", "or", "but",
  "is", "it", "be", "as", "by", "if", "so", "do", "no", "not", "my", "we",
  "this", "that", "with", "from", "have", "make", "code", "data", "file",
  "user", "app", "api", "use", "using", "when", "then", "also", "just",
]);

const GENERIC_STRENGTH_SKIP = new Set([
  "state", "handle", "batch", "inline", "clamp", "cache", "stream",
]);

const EXTRA_STRENGTH_SPECS: readonly {
  readonly id: string;
  readonly term: string;
  readonly pattern: RegExp;
  readonly definition: string;
}[] = [
  {
    id: "guard-clauses",
    term: "guard clauses",
    pattern: /\bguard clauses?\b/i,
    definition: "Early returns keep happy-path logic flat, readable, and easy to verify.",
  },
  {
    id: "pure-helpers",
    term: "pure helpers",
    pattern: /\bpure (?:helper|function)s?\b/i,
    definition: "Side-effect-free helpers are deterministic, reusable, and trivial to unit test.",
  },
  {
    id: "strict-types",
    term: "strict types",
    pattern: /\bstrict types?\b/i,
    definition: "Strict boundary types prevent silent shape drift and eliminate guesswork.",
  },
  {
    id: "early-returns",
    term: "early returns",
    pattern: /\bearly returns?\b/i,
    definition: "Early returns avoid deep nesting and clarify precondition failures.",
  },
  {
    id: "typed-errors",
    term: "typed errors",
    pattern: /\btyped errors?\b/i,
    definition: "Explicit error types force callers to handle failure modes cleanly.",
  },
  {
    id: "minimal-diff",
    term: "minimal diff",
    pattern: /\bminimal diff\b/i,
    definition: "Scoping edits tightly lowers regression risk and speeds up code review.",
  },
  {
    id: "behavior-preserving",
    term: "behavior-preserving",
    pattern: /\bbehavior[- ]preserving\b/i,
    definition: "Clarifies that refactoring must not alter external contracts or outputs.",
  },
  {
    id: "zero-dead-code",
    term: "zero dead code",
    pattern: /\bzero dead code\b/i,
    definition: "Prevents leftover unused helpers, branches, and stale imports.",
  },
  {
    id: "boundary-tests",
    term: "boundary value tests",
    pattern: /\bboundary(?: value)? tests?\b/i,
    definition: "Pins edge-case verification (empty, min, max, invalid) instead of 'make sure it works'.",
  },
];

const TASK_SIGNALS: readonly (readonly [TaskType, RegExp])[] = [
  [
    "planning",
    /\b(?:remaining work|what(?:'s| is) (?:left|missing|remaining)|what (?:all )?(?:features? )?(?:are missing|(?:we |i )?(?:can |should )?(?:add|improve|build|do))|gap analysis|roadmap|feature parity|match(?:ing)? the func?t(?:ion|on)ality|next steps?)\b/i,
  ],
  ["bug_fix", /\b(?:fix|bug|error|crash(?:es|ing|ed)?|exception|traceback|stack trace|broken|fail(?:s|ing|ed)?|doesn'?t work|isn'?t working|not working|stopped working|freezes?|wrong)\b/i],
  ["refactor", /\b(?:refactor|clean up|simplify|restructure|rename|extract|decouple|modularize|flatten|dead code|readable)\b/i],
  ["performance", /\b(?:fast(?:er)?|slow(?:ly)?|latency|p95|p99|memory|ram|cpu|oom|optimize|profile|benchmark|lag|freeze|throughput)\b/i],
  ["testing", /\b(?:test|tests|unit test|integration|pytest|unittest|jest|vitest|fuzz|property|coverage|mock|fake|regression|verify)\b/i],
  ["planning", /\b(?:audit|compare|review)\b/i],
  ["architecture", /\b(?:architect(?:ure)?|design|schema|database|api|endpoint|system|microservice|queue|cache|scale|scalable|migration)\b/i],
  ["feature", /\b(?:build|create|add|implement|write|make|generate|develop|support|scaffold)\b/i],
];

const TASK_LABELS: Readonly<Record<TaskType, string>> = {
  bug_fix: "Bug Fix",
  refactor: "Refactor",
  performance: "Performance",
  testing: "Testing",
  architecture: "Architecture / Design",
  planning: "Review / Planning",
  feature: "Feature / Build",
  general: "General",
};

const STACK_RE = /\b(?:python|typescript|javascript|ts|js|react|next\.?js|vue|svelte|node|go|golang|rust|c\+\+|java|c#|dotnet|sql|postgres(?:ql)?|sqlite|mysql|redis|supabase|prisma|drizzle|stripe|html|css|tailwind|shadcn|radix|fastapi|django|flask|express|pytest|unittest|vitest|jest|playwright|cypress|powershell|bash|docker|k8s|kubernetes|grpc|graphql|rest|http|mcp|electron|tauri|codemirror|ollama|zustand|redux|vite)\b/i;
const VERIFY_RE = /\b(?:test|tests|pytest|unittest|jest|vitest|playwright|benchmark|verify|assert|acceptance criteria|done when|pass(?:es|ing)?|check|lint|typecheck|mypy|tsc|repro|smoke test)\b/i;
const CONSTRAINT_RE = /\b(?:must|constraint|constraints|non-goal|out of scope|scope lock|minimal diff|surgical|behavior-preserving|no external|stdlib|zero dep|do not modify|don't touch|only modify|only edit|keep|preserve|backward compatible|limit|cap|under \d+|max \d+|timeout)\b/i;
const FORMAT_RE = /\b(?:json|yaml|markdown|table|bullet|bullets|diff|patch|code only|schema|csv|xml|one sentence|concise|step[- ]by[- ]step|format)\b/i;
const EXPECTED_ACTUAL_RE = /\b(?:expected|actual|instead of|returns .* instead|should return|stack trace|traceback|repro|when i)\b/i;
const FILE_ANCHOR_RE = /`[^`\n]{2,80}`|\b(?:src|apps|packages|components|pages|api|lib)\/[A-Za-z0-9._/-]+|\b[A-Za-z0-9_-]+\.(?:tsx?|jsx?|py|rs|go|sql|css|json|html|ps1|md|yml)\b|\b(?:function|class|component|hook|endpoint|route|table)\s+[A-Za-z0-9_/-]+/i;
const PLAN_FIRST_RE = /\b(?:plan first|plan-first|before writing (?:any )?code|before (?:making |editing )?changes|outline (?:a |the )?plan|wait for (?:my )?approval|step-by-step plan)\b/i;
const MEGA_FEATURE_HITS_RE = /\b(?:auth(?:entication)?|login|signup|dashboard|billing|stripe|payments?|database|schema|admin|notifications?|analytics|chat|search|uploads?|deploy(?:ment)?|settings|roles?)\b/gi;
const DELIMITER_RE = /(?:```|~~~|<[a-z][a-z0-9_-]{1,24}>|^#{1,4}\s+|^\s*[-*]\s+|^\s*\d+\.\s+)/im;
const IMPERATIVE_START_RE = /^\s*(?:build|create|add|implement|write|fix|debug|diagnose|refactor|optimize|profile|design|architect|review|explain|compare|analyze|audit|migrate|convert|extract|remove|delete|update|validate|parse|generate|test|benchmark|document|list|summarize|outline|inspect|check|map|run|plan|rewrite|simplify|split|merge|replace|introduce|enforce|configure|deploy|secure|sanitize|harden|prevent|stop|reduce|eliminate|avoid|make|use|keep|ensure|handle)\b/i;

function makeTrieNode(): TrieNode {
  return { children: new Map(), hits: [] };
}

function tokensOf(phrase: string): string[] {
  TOKEN_RE.lastIndex = 0;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(phrase)) !== null) out.push(normalizeToken(m[0]));
  return out;
}

export class VocabIndex {
  readonly entries: ReadonlyMap<string, VocabEntry>;
  readonly exactRoot: TrieNode;
  readonly stemRoot: TrieNode;
  readonly termCoreById: ReadonlyMap<string, readonly string[]>;
  readonly keywordToDomains: ReadonlyMap<string, ReadonlySet<string>>;
  readonly fuzzyBuckets: ReadonlyMap<string, readonly FuzzyPhrase[]>;
  readonly strengthPatterns: readonly (readonly [RegExp, VocabEntry])[];

  constructor(entries: readonly VocabEntry[]) {
    const entryMap = new Map<string, VocabEntry>();
    const exactRoot = makeTrieNode();
    const stemRoot = makeTrieNode();
    const termCoreById = new Map<string, readonly string[]>();
    const keywordToDomains = new Map<string, Set<string>>();
    const fuzzyBuckets = new Map<string, FuzzyPhrase[]>();
    const seenFuzzy = new Set<string>();
    const strengthPatterns: (readonly [RegExp, VocabEntry])[] = [];

    for (const entry of entries) {
      entryMap.set(entry.id, entry);
      const cleanTerm = cleanReplacementTerm(entry.term);
      termCoreById.set(entry.id, tokensOf(cleanTerm));

      if (cleanTerm.length >= 5 && !GENERIC_STRENGTH_SKIP.has(cleanTerm.toLowerCase())) {
        strengthPatterns.push([new RegExp(`\\b${escapeRegExp(cleanTerm)}\\b`, "i"), entry]);
      }

      for (const kw of entry.context_keywords) {
        const lower = kw.toLowerCase();
        let set = keywordToDomains.get(lower);
        if (!set) {
          set = new Set();
          keywordToDomains.set(lower, set);
        }
        for (const dom of entry.domains) set.add(dom);
      }

      for (const trigger of entry.triggers) {
        const toks = tokensOf(trigger);
        if (toks.length === 0) continue;

        // Exact trie
        let node = exactRoot;
        for (const tok of toks) {
          let next = node.children.get(tok);
          if (!next) {
            next = makeTrieNode();
            node.children.set(tok, next);
          }
          node = next;
        }
        node.hits.push({ entryId: entry.id, rawTrigger: trigger });

        // Conservative stemmed trie (phrases <= 4 tokens)
        if (toks.length <= 4) {
          const stems = toks.map(lightStem);
          if (stems.some((s, i) => s !== toks[i])) {
            let snode = stemRoot;
            for (const st of stems) {
              let next = snode.children.get(st);
              if (!next) {
                next = makeTrieNode();
                snode.children.set(st, next);
              }
              snode = next;
            }
            snode.hits.push({ entryId: entry.id, rawTrigger: trigger });
          }
        }

        // Fuzzy bucket keyed by `<tokenLen>:<firstChar>`
        const normPhrase = toks.join(" ");
        const dedupeKey = `${entry.id}::${normPhrase}`;
        if (!seenFuzzy.has(dedupeKey) && normPhrase.length >= 5 && toks.length <= 5 && !FUZZY_STOPWORDS.has(normPhrase)) {
          seenFuzzy.add(dedupeKey);
          const bucketKey = `${toks.length}:${normPhrase[0] ?? ""}`;
          let bucket = fuzzyBuckets.get(bucketKey);
          if (!bucket) {
            bucket = [];
            fuzzyBuckets.set(bucketKey, bucket);
          }
          bucket.push({ normPhrase, entryId: entry.id, rawTrigger: trigger, tokenLen: toks.length });
        }
      }
    }

    this.entries = entryMap;
    this.exactRoot = exactRoot;
    this.stemRoot = stemRoot;
    this.termCoreById = termCoreById;
    this.keywordToDomains = keywordToDomains;
    this.fuzzyBuckets = fuzzyBuckets;
    this.strengthPatterns = strengthPatterns;
  }
}

const GIBBERISH_MASH_RE = /(?:asdf|sdfg|dfgh|fghj|ghjk|hjkl|lkjf|kjfd|jfds|fdsa|dslf|lfkj|adsl|dalf|sjfe|jfla|qwerty|qwer|zxcv|uiop)/i;
const REPEAT_CHAR_RE = /(.)\1{3,}/i;

function isGibberishToken(word: string, spell?: SpellChecker): boolean {
  if (word.length < 4) return false;
  if (/[a-z][A-Z]/.test(word)) return false;
  if (spell && spell.isCorrect(word)) return false;
  if (REPEAT_CHAR_RE.test(word)) return true;
  if (word.length >= 4 && GIBBERISH_MASH_RE.test(word)) return true;
  const vowels = (word.match(/[aeiouy]/gi) ?? []).length;
  if (word.length >= 4 && vowels === 0) return true;
  if (word.length >= 6 && /[bcdfghjklmnpqrstvwxyz]{6,}/i.test(word)) return true;
  return word.length >= 7 && vowels / word.length < 0.14;
}

/** Detects keyboard mash or unintelligible text so scoring and AI rewrites never treat it as a valid prompt. */
export function looksLikeGibberish(text: string, spell?: SpellChecker): boolean {
  const masked = findMaskedRanges(text);
  const unmasked = blankMaskedRanges(text, masked);
  const words = unmasked.match(/[A-Za-z]{3,}/g) ?? [];
  if (words.length === 0) return false;

  const mashHits = words.filter((w) => isGibberishToken(w, spell)).length;
  if (words.length === 1) {
    const only = words[0] ?? "";
    return only.length >= 8 && isGibberishToken(only, spell);
  }
  if (mashHits > 0 && mashHits / words.length >= 0.45) return true;

  if (spell && words.length >= 3) {
    const unknown = words.filter((w) => !/[a-z][A-Z]/.test(w) && !spell.isCorrect(w)).length;
    if (unknown / words.length >= 0.75) return true;
  }
  return false;
}

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

const SECTION_HEADING_LINE_RE =
  /^(?:[ \t]*)(?:#{1,6}[ \t]+|\*\*)?(?:constraints|verification|output format|reproduction|expected)(?:\s*:|\*\*|\s*$)/i;

function maskFencedOnly(text: string): string {
  const fenced = findMaskedRanges(text).filter((r) => {
    const head = text.slice(r.start, r.start + 3);
    return head === "```" || head === "~~~";
  });
  return blankMaskedRanges(text, fenced);
}

export function splitPromptSections(text: string): { readonly primary: string; readonly trailingSections: string } {
  const masked = maskFencedOnly(text);
  const lines = masked.split(/\r?\n/);
  let offset = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (i > 0 && SECTION_HEADING_LINE_RE.test(line)) {
      const primary = text.slice(0, offset).trim();
      const trailingSections = text.slice(offset).trim();
      if (primary.length >= 5 && trailingSections.length > 0) {
        return { primary, trailingSections };
      }
    }
    offset += line.length;
    if (text[offset] === "\r" && text[offset + 1] === "\n") offset += 2;
    else if (text[offset] === "\n") offset += 1;
  }
  return { primary: text, trailingSections: "" };
}

export function detectTaskType(text: string): TaskType {
  const unmasked = blankMaskedRanges(text, findMaskedRanges(text));
  const { primary } = splitPromptSections(unmasked);
  for (const [taskId, pattern] of TASK_SIGNALS) {
    if (pattern.test(primary)) return taskId;
  }
  return "general";
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function keywordMatches(kw: string, tokenSet: ReadonlySet<string>, unmaskedLower: string): boolean {
  if (tokenSet.has(kw)) return true;
  if ((kw.includes(" ") || /[^a-z0-9]/.test(kw)) && unmaskedLower.includes(kw)) return true;
  return false;
}

function alreadyUsesTerm(
  index: VocabIndex,
  entryId: string,
  spanTokens: readonly string[],
  tokenSet: ReadonlySet<string>,
  stemmedTokenSet: ReadonlySet<string>,
  allNorms: readonly string[],
): boolean {
  const core = index.termCoreById.get(entryId);
  if (!core || core.length === 0) return false;
  if (core.length === spanTokens.length && core.every((t, idx) => t === spanTokens[idx])) return true;

  if (core.length === 1) {
    const word = core[0] ?? "";
    return word.length >= 4 && (tokenSet.has(word) || stemmedTokenSet.has(lightStem(word)));
  }

  for (let i = 0; i <= allNorms.length - core.length; i += 1) {
    let allEq = true;
    for (let k = 0; k < core.length; k += 1) {
      if (allNorms[i + k] !== core[k]) {
        allEq = false;
        break;
      }
    }
    if (allEq) return true;
  }
  return false;
}

function applyFixes(text: string, diagnostics: readonly PromptDiagnostic[]): string {
  if (diagnostics.length === 0) return text;
  let result = text;
  const sorted = [...diagnostics].sort((a, b) => b.start - a.start);
  for (const d of sorted) {
    const first = d.suggestions[0];
    if (!first || first.kind === "hint" || first.action) continue;
    let after = result.slice(d.end);
    if (first.capitalizeNext && after.length > 0 && /[a-z]/.test(after[0] ?? "")) {
      after = (after[0] ?? "").toUpperCase() + after.slice(1);
    }
    result = result.slice(0, d.start) + first.replacement + after;
  }
  result = result.replace(/(?<=[^\s\n])[ \t]{2,}/g, " ");
  result = result.replace(/ +([.,!?;:])/g, "$1");
  return text.trim() ? result.trim() : result;
}

function buildDocChecks(
  fullText: string,
  unmaskedText: string,
  taskType: TaskType,
  wordCount: number,
  diagnostics: readonly PromptDiagnostic[],
): DocCheck[] {
  if (wordCount === 0) return [];
  const checks: DocCheck[] = [];
  const hasDelim = DELIMITER_RE.test(fullText);
  const hasStack = STACK_RE.test(fullText);
  const hasVerify = VERIFY_RE.test(unmaskedText);
  const hasConstraint = CONSTRAINT_RE.test(unmaskedText);
  const hasFormat = FORMAT_RE.test(unmaskedText);
  const hasExpAct = EXPECTED_ACTUAL_RE.test(unmaskedText);
  const hasAnchor = FILE_ANCHOR_RE.test(fullText);
  const hasPlanFirst = PLAN_FIRST_RE.test(unmaskedText);
  const megaFeatureCount = new Set((unmaskedText.toLowerCase().match(MEGA_FEATURE_HITS_RE) ?? [])).size;
  const hasImperative = IMPERATIVE_START_RE.test(unmaskedText.trimStart());

  if (hasImperative) {
    checks.push({
      id: "doc-imperative",
      status: "pass",
      title: "Direct imperative opening",
      tip: "Leading with an action verb activates clear instruction-following immediately.",
    });
  } else if (wordCount >= 5) {
    checks.push({
      id: "doc-imperative",
      status: "warn",
      title: "Open with a clear action verb",
      tip: "Start directly with the command ('Diagnose…', 'Refactor…', 'Implement…').",
    });
  }

  if (taskType === "bug_fix" && wordCount >= 5) {
    checks.push({
      id: "doc-exp-act",
      status: hasExpAct ? "pass" : "warn",
      title: "Expected vs. actual behavior",
      tip: hasExpAct
        ? "Clear bug context detected."
        : "Include 'Expected: ... Actual: ...' (plus repro input) to prevent symptom-only patches.",
      insertSnippet: "\n\nExpected: <correct behavior>\nActual: <current error or wrong output>",
    });
  }

  if (["bug_fix", "refactor", "performance"].includes(taskType) && wordCount >= 5) {
    checks.push({
      id: "doc-anchor",
      status: hasAnchor ? "pass" : "warn",
      title: "Target file or symbol pinned",
      tip: hasAnchor
        ? "Exact file, symbol, or component anchor detected."
        : "Why it matters: naming the exact file or function stops the AI from editing the wrong module.",
      insertSnippet: "\n\nTarget files/symbols: `<file-path-or-function>`",
    });
  }

  if (["feature", "architecture"].includes(taskType) && megaFeatureCount >= 3 && !hasPlanFirst) {
    checks.push({
      id: "doc-plan-first",
      status: "warn",
      title: "Multi-feature ask missing Plan-First Gate",
      tip: "Why it matters: building 3+ subsystems in one shot causes AI doom loops. Ask for a file-by-file plan first and approve before edits.",
      insertSnippet:
        "\n\nPlan first: list the exact files you will create/modify and edge cases, then wait for my approval before writing code.",
    });
  }

  if (["feature", "refactor", "bug_fix", "architecture", "performance"].includes(taskType) && wordCount >= 6) {
    checks.push({
      id: "doc-constraints",
      status: hasConstraint ? "pass" : "warn",
      title: "Scope & constraints",
      tip: hasConstraint
        ? "Guardrails detected."
        : "Add boundaries (e.g., 'Minimal diff; preserve public API; zero new deps; Non-goals: ...').",
      insertSnippet: "\n\nConstraints:\n- Minimal diff; keep unrelated code unchanged.\n- Non-goals: ",
    });
  }

  if (["feature", "refactor", "bug_fix", "testing", "performance"].includes(taskType) && wordCount >= 6) {
    checks.push({
      id: "doc-verify",
      status: hasVerify ? "pass" : "warn",
      title: "Verification / definition of done",
      tip: hasVerify
        ? "Verification check included."
        : "Give a deterministic finish line (e.g., 'Add regression test and run vitest/pytest').",
      insertSnippet: "\n\nVerification:\n- Add tests covering the main path and boundary cases, and run the test suite.",
    });
  }

  if (["feature", "testing", "performance"].includes(taskType) && wordCount >= 6) {
    checks.push({
      id: "doc-stack",
      status: hasStack ? "pass" : "info",
      title: "Stack / environment pinned",
      tip: hasStack
        ? "Language or framework specified."
        : "Naming language, version, or framework stops the AI from guessing boilerplate.",
    });
  }

  if (wordCount >= 10) {
    checks.push({
      id: "doc-format",
      status: hasFormat ? "pass" : "info",
      title: "Output format specified",
      tip: hasFormat
        ? "Output format declared."
        : "Specify format (e.g., 'unified diff', 'JSON schema', or 'concise bullet plan').",
      insertSnippet: "\n\nOutput format: concise summary + minimal code diff.",
    });
  }

  if (wordCount >= 70 && !hasDelim) {
    checks.push({
      id: "doc-structure",
      status: "warn",
      title: "Unstructured long prompt (Lost in the Middle risk)",
      tip: "Prompts over ~70 words lose constraint recall in the middle. Use XML tags or Markdown headers.",
    });
  } else if (hasDelim) {
    checks.push({
      id: "doc-structure",
      status: "pass",
      title: "Structured with delimiters/lists",
      tip: "Headers, bullets, or XML/code blocks cleanly separate instructions from context.",
    });
  }

  const hasRunonSentence = unmaskedText
    .split(/(?<=[.!?])\s+|\n+/)
    .some((s) => {
      const t = s.trim();
      if (!t || t.startsWith("-") || t.startsWith("*") || t.startsWith("#")) return false;
      return (t.match(/[A-Za-z0-9']+/g) ?? []).length > 42;
    });
  if (hasRunonSentence) {
    checks.push({
      id: "doc-runon",
      status: "warn",
      title: "Long run-on sentence (42+ words)",
      tip: "Break multi-clause paragraphs into short imperative sentences or bullet points so no requirement gets buried.",
    });
  }

  const fillerCount = diagnostics.filter((d) => d.category === "filler").length;
  if (wordCount >= 8 && fillerCount >= 2) {
    checks.push({
      id: "doc-filler-density",
      status: "warn",
      title: `${fillerCount} filler/hedging phrases detected`,
      tip: "Click 'Cut filler' to remove padding tokens and sharpen focus.",
    });
  }

  return checks;
}

export function structurePrompt(text: string, style: "markdown" | "xml" = "markdown"): string {
  const raw = text.trim();
  if (!raw) return "";
  const task = detectTaskType(raw);
  const hasVerify = VERIFY_RE.test(raw);
  const hasConstraint = CONSTRAINT_RE.test(raw);
  const hasExp = EXPECTED_ACTUAL_RE.test(raw);

  if (style === "xml") {
    const hasTaskTag = /<task>/i.test(raw);
    const hasConstraintTag = /<constraints>/i.test(raw);
    const hasVerifyTag = /<verification>/i.test(raw);
    const hasOutputTag = /<output_format>/i.test(raw);
    const parts = [hasTaskTag ? raw : `<task>\n${raw}\n</task>`];
    if (task === "bug_fix" && !hasExp && !/<reproduction>/i.test(raw)) {
      parts.push("<reproduction>\nExpected: \nActual: \n</reproduction>");
    }
    if (!hasConstraint && !hasConstraintTag) {
      parts.push(
        "<constraints>\n- Make a minimal diff; keep unrelated code unchanged.\n- Use explicit error handling and strict types.\n</constraints>",
      );
    }
    if (!hasVerify && !hasVerifyTag) {
      parts.push(
        "<verification>\n- Add tests for the happy path and boundary cases.\n- Run the relevant test suite and report results.\n</verification>",
      );
    }
    if (!hasOutputTag) {
      parts.push("<output_format>\nConcise summary + minimal code diff.\n</output_format>");
    }
    return parts.join("\n\n");
  }

  const hasTaskHeading = /^###\s+Task\b/im.test(raw);
  const hasConstraintHeading = /^###\s+Constraints\b/im.test(raw);
  const hasVerifyHeading = /^###\s+Verification\b/im.test(raw);
  const hasOutputHeading = /^###\s+Output Format\b/im.test(raw);

  const parts = [hasTaskHeading ? raw : `### Task\n${raw}`];
  if (task === "bug_fix" && !hasExp && !/^###\s+Reproduction\b/im.test(raw)) {
    parts.push("### Reproduction\n- **Expected:** \n- **Actual:** ");
  }
  if (!hasConstraint && !hasConstraintHeading) {
    parts.push(
      "### Constraints\n- Minimal diff; keep unrelated code and public signatures unchanged.\n- Prefer positive, explicit target patterns.",
    );
  }
  if (!hasVerify && !hasVerifyHeading) {
    parts.push("### Verification\n- Add targeted tests (happy path + boundary values) and run the test suite.");
  }
  if (!hasOutputHeading) {
    parts.push("### Output Format\nConcise summary + minimal code diff.");
  }
  return parts.join("\n\n");
}

interface RawSpanHit {
  entryId: string;
  rawTrigger: string;
  matchKind: "exact" | "stem" | "fuzzy";
  similarity: number;
}

const CATEGORY_PRIORITY: Readonly<Record<DiagnosticCategory, number>> = {
  spelling: 5,
  vocab: 4,
  ambiguous: 3,
  filler: 3,
  structure: 2,
  strength: 1,
};

export function analyzePrompt(
  text: string,
  index: VocabIndex,
  options: AnalyzeOptions = {},
): AnalysisReport {
  const startMs = nowMs();

  if (!text || !text.trim()) {
    return {
      text,
      taskType: "general",
      taskLabel: "General",
      detectedDomains: [],
      skippedCodeRegions: 0,
      wordCount: 0,
      tokenEstimate: 0,
      safeTokenSavings: 0,
      scores: { overall: 0, clarity: 0, precision: 0, structure: 0, actionability: 0 },
      counts: { vocab: 0, ambiguous: 0, filler: 0, structure: 0, strength: 0, spelling: 0 },
      diagnostics: [],
      docChecks: [],
      safeFixedPrompt: text,
      rewrittenPrompt: text,
      elapsedMs: nowMs() - startMs,
    };
  }

  const fuzzy = Boolean(options.fuzzy);
  const includeCode = Boolean(options.includeCode);
  const showStrengths = options.showStrengths !== false;
  const maxCandidates = Math.max(1, Math.min(10, options.maxCandidates ?? 4));
  const hints = [...new Set((options.domainHints ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean))];
  const hintSet = new Set(hints);

  const masked = includeCode ? [] : findMaskedRanges(text);
  const tokens = tokenizeUnmasked(text, masked);
  const unmaskedText = blankMaskedRanges(text, masked);
  const unmaskedLower = unmaskedText.toLowerCase();
  const allNorms = tokens.map((t) => t.norm);
  const tokenSet = new Set(allNorms);
  const stemmedTokenSet = new Set(allNorms.map(lightStem));

  // 1. Whole-prompt domain detection
  const domainScores = new Map<string, number>();
  for (const h of hints) domainScores.set(h, (domainScores.get(h) ?? 0) + 12);

  for (const [kw, domains] of index.keywordToDomains) {
    if (!keywordMatches(kw, tokenSet, unmaskedLower)) continue;
    const weight = 1 / Math.sqrt(Math.max(1, domains.size));
    for (const dom of domains) {
      domainScores.set(dom, (domainScores.get(dom) ?? 0) + weight);
    }
  }

  for (const [eid, entry] of index.entries) {
    const core = index.termCoreById.get(eid);
    if (core && core.length === 1 && (core[0]?.length ?? 0) >= 5 && tokenSet.has(core[0] ?? "")) {
      for (const dom of entry.domains) {
        domainScores.set(dom, (domainScores.get(dom) ?? 0) + 1.5);
      }
    }
  }

  const detectedDomains: DomainScore[] = [...domainScores.entries()]
    .filter(([, weight]) => weight >= 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([domain, weight]) => ({ domain, weight }));
  const topDomains = detectedDomains.map((d) => d.domain);

  // 2. Token-trie walk (exact + conservative stem)
  const spanHits = new Map<string, { startIdx: number; endIdx: number; hits: Map<string, RawSpanHit> }>();
  const recordHit = (si: number, ei: number, hit: RawSpanHit): void => {
    const key = `${si}:${ei}`;
    let bucket = spanHits.get(key);
    if (!bucket) {
      bucket = { startIdx: si, endIdx: ei, hits: new Map() };
      spanHits.set(key, bucket);
    }
    const existing = bucket.hits.get(hit.entryId);
    if (!existing || (existing.matchKind !== "exact" && hit.matchKind === "exact")) {
      bucket.hits.set(hit.entryId, hit);
    }
  };

  for (let i = 0; i < tokens.length; i += 1) {
    let node: TrieNode | undefined = index.exactRoot;
    for (let j = i; j < tokens.length && node; j += 1) {
      const tok = tokens[j];
      if (!tok) break;
      node = node.children.get(tok.norm);
      if (!node) break;
      for (const h of node.hits) {
        recordHit(i, j + 1, { entryId: h.entryId, rawTrigger: h.rawTrigger, matchKind: "exact", similarity: 1 });
      }
    }

    let snode: TrieNode | undefined = index.stemRoot;
    for (let j = i; j < tokens.length && snode; j += 1) {
      const tok = tokens[j];
      if (!tok) break;
      snode = snode.children.get(lightStem(tok.norm));
      if (!snode) break;
      for (const h of snode.hits) {
        recordHit(i, j + 1, { entryId: h.entryId, rawTrigger: h.rawTrigger, matchKind: "stem", similarity: 0.96 });
      }
    }
  }

  // 3. Optional fuzzy matching for near-misses/typos
  if (fuzzy) {
    for (let i = 0; i < tokens.length; i += 1) {
      for (let len = 1; len <= Math.min(5, tokens.length - i); len += 1) {
        const key = `${i}:${i + len}`;
        if (spanHits.has(key)) continue;
        const window = allNorms.slice(i, i + len).join(" ");
        if (window.length < 6 || FUZZY_STOPWORDS.has(window)) continue;
        const bucket = index.fuzzyBuckets.get(`${len}:${window[0] ?? ""}`);
        if (!bucket) continue;

        let best = 0;
        const found: { entryId: string; rawTrigger: string; ratio: number }[] = [];
        for (const phrase of bucket) {
          if (Math.abs(phrase.normPhrase.length - window.length) > Math.max(2, Math.floor(window.length * 0.2))) {
            continue;
          }
          const ratio = similarityRatio(window, phrase.normPhrase);
          const threshold = len === 1 ? 0.88 : 0.82;
          if (ratio >= threshold) {
            found.push({ entryId: phrase.entryId, rawTrigger: phrase.rawTrigger, ratio });
            if (ratio > best) best = ratio;
          }
        }
        for (const item of found) {
          if (item.ratio >= best - 0.04) {
            recordHit(i, i + len, {
              entryId: item.entryId,
              rawTrigger: item.rawTrigger,
              matchKind: "fuzzy",
              similarity: item.ratio,
            });
          }
        }
      }
    }
  }

  // 4. Score vocabulary diagnostics
  const vocabDiags: PromptDiagnostic[] = [];
  let vCounter = 0;

  for (const { startIdx, endIdx, hits } of spanHits.values()) {
    const firstTok = tokens[startIdx];
    const lastTok = tokens[endIdx - 1];
    if (!firstTok || !lastTok) continue;
    const spanTokens = allNorms.slice(startIdx, endIdx);
    const original = text.slice(firstTok.start, lastTok.end);
    const scored: { sug: SuggestionOption; entry: VocabEntry; score: number }[] = [];

    for (const hit of hits.values()) {
      if (alreadyUsesTerm(index, hit.entryId, spanTokens, tokenSet, stemmedTokenSet, allNorms)) continue;
      const entry = index.entries.get(hit.entryId);
      if (!entry) continue;

      let score =
        hit.matchKind === "exact"
          ? 50
          : hit.matchKind === "stem"
            ? 44
            : 22 + (hit.similarity - 0.75) * 80;

      score += Math.min(24, Math.max(0, endIdx - startIdx - 1) * 5);
      score += entry.priority * 1.4;

      let ctxHits = 0;
      for (const kw of entry.context_keywords) {
        if (keywordMatches(kw, tokenSet, unmaskedLower)) ctxHits += 1;
      }
      score += Math.min(20, ctxHits * 4.5);

      let domBonus = 0;
      for (const dom of entry.domains) {
        if (hintSet.has(dom)) domBonus = Math.max(domBonus, 12);
        else if (topDomains[0] === dom && (domainScores.get(dom) ?? 0) >= 1.5) domBonus = Math.max(domBonus, 8);
        else if (topDomains.slice(1, 3).includes(dom) && (domainScores.get(dom) ?? 0) >= 1.5) {
          domBonus = Math.max(domBonus, 4.5);
        }
      }
      score += domBonus;

      scored.push({
        entry,
        score,
        sug: {
          label: entry.term,
          replacement: matchCase(original, cleanReplacementTerm(entry.term)),
          detail: entry.definition,
          contrast: entry.contrast,
          score: Math.round(score * 10) / 10,
          matchKind: hit.matchKind,
          domains: entry.domains,
          kind: "replace",
        },
      });
    }

    if (scored.length === 0) continue;
    scored.sort((a, b) => b.score - a.score || a.entry.term.localeCompare(b.entry.term));
    const top = scored[0];
    if (!top) continue;

    vCounter += 1;
    vocabDiags.push({
      id: `vocab-${vCounter}-${firstTok.start}`,
      start: firstTok.start,
      end: lastTok.end,
      original,
      category: "vocab",
      severity: "warning",
      ruleId: `vocab:${top.entry.id}`,
      title: `Upgrade to '${top.entry.term}'`,
      message: top.entry.definition,
      suggestions: scored.slice(0, maxCandidates).map((s) => s.sug),
      contrast: top.entry.contrast,
      exampleBefore: top.entry.example_before,
      exampleAfter: top.entry.example_after,
      score: top.score,
    });
  }

  // 5. Inline style, filler, ambiguity, and sentence-structure rules
  const lintDiags = runInlineLintRules(text, masked, options.maxRunonWords);

  // 5b. Offline spelling (Hunspell + programming allowlist)
  const spellDiags = options.spell
    ? buildSpellingDiagnostics(text, tokens, options.spell, {
        includeTrailingWord: Boolean(options.spellIncludeTrailing),
      })
    : [];

  // 6. Green strength highlights for strong technical terms already used
  const strengthDiags: PromptDiagnostic[] = [];
  if (showStrengths) {
    const seen = new Set<string>();
    for (const spec of EXTRA_STRENGTH_SPECS) {
      const m = spec.pattern.exec(unmaskedText);
      if (!m) continue;
      seen.add(spec.id);
      strengthDiags.push({
        id: `strength-extra-${spec.id}-${m.index}`,
        start: m.index,
        end: m.index + m[0].length,
        original: text.slice(m.index, m.index + m[0].length),
        category: "strength",
        severity: "positive",
        ruleId: `strength:${spec.id}`,
        title: `Good phrase: ${spec.term}`,
        message: spec.definition,
        suggestions: [],
        contrast: "",
        exampleBefore: "",
        exampleAfter: "",
        score: 48,
      });
    }
    for (const [pat, entry] of index.strengthPatterns) {
      if (seen.has(entry.id)) continue;
      const m = pat.exec(unmaskedText);
      if (!m) continue;
      seen.add(entry.id);
      strengthDiags.push({
        id: `strength-${entry.id}-${m.index}`,
        start: m.index,
        end: m.index + m[0].length,
        original: text.slice(m.index, m.index + m[0].length),
        category: "strength",
        severity: "positive",
        ruleId: `strength:${entry.id}`,
        title: `Strong term: ${entry.term}`,
        message: entry.definition,
        suggestions: [],
        contrast: entry.contrast,
        exampleBefore: "",
        exampleAfter: "",
        score: 40,
      });
      if (strengthDiags.length >= 16) break;
    }
  }

  // 7. Priority-based non-overlapping interval merge
  const combined = [...vocabDiags, ...lintDiags, ...spellDiags, ...strengthDiags].sort((a, b) => {
    const errDiff = (a.severity === "error" ? 0 : 1) - (b.severity === "error" ? 0 : 1);
    if (errDiff !== 0) return errDiff;
    const catDiff = CATEGORY_PRIORITY[b.category] - CATEGORY_PRIORITY[a.category];
    if (catDiff !== 0) return catDiff;
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return b.score - a.score || a.start - b.start;
  });

  const selected: PromptDiagnostic[] = [];
  const used: { start: number; end: number }[] = [];
  for (const d of combined) {
    if (used.some((r) => d.start < r.end && d.end > r.start)) continue;
    used.push({ start: d.start, end: d.end });
    selected.push(d);
  }
  selected.sort((a, b) => a.start - b.start || a.end - b.end);

  // 8. Document checks and non-punishing 0-100 quality scores
  const taskType = detectTaskType(unmaskedText);
  const docChecks = buildDocChecks(text, unmaskedText, taskType, tokens.length, selected);
  const counts: Record<DiagnosticCategory, number> = {
    vocab: 0,
    ambiguous: 0,
    filler: 0,
    structure: 0,
    strength: 0,
    spelling: 0,
  };
  for (const d of selected) counts[d.category] += 1;

  const isGibberish = looksLikeGibberish(unmaskedText, options.spell);

  let clarity = Math.round(
    Math.max(15, Math.min(100, 100 - counts.filler * 6 - counts.ambiguous * 8 - counts.spelling * 4)),
  );
  let precision = Math.round(
    Math.max(
      15,
      Math.min(
        100,
        88 - counts.vocab * 8 - counts.ambiguous * 5 - counts.spelling * 3 + Math.min(18, counts.strength * 5),
      ),
    ),
  );
  let structPenalty = counts.structure * 11;
  if (docChecks.some((c) => c.id === "doc-structure" && c.status === "warn")) structPenalty += 18;
  if (docChecks.some((c) => c.id === "doc-imperative" && c.status === "warn")) structPenalty += 10;
  let structure = Math.round(Math.max(20, Math.min(100, 96 - structPenalty)));

  const actionable = docChecks.filter((c) => c.status === "pass" || c.status === "warn");
  let actionability = actionable.length
    ? Math.round(25 + (actionable.filter((c) => c.status === "pass").length / actionable.length) * 75)
    : tokens.length >= 4
      ? 70
      : 40;

  if (isGibberish) {
    clarity = Math.min(clarity, 18);
    precision = Math.min(precision, 15);
    structure = Math.min(structure, 25);
    actionability = Math.min(actionability, 20);
  }
  const overall = Math.round(clarity * 0.28 + precision * 0.28 + structure * 0.22 + actionability * 0.22);

  const safeFixedPrompt = applyFixes(text, selected.filter((d) => d.category === "filler"));
  // Spelling is only auto-applied when the dictionary offers exactly one unambiguous fix.
  const rewrittenPrompt = applyFixes(
    text,
    selected.filter(
      (d) =>
        d.category === "vocab" ||
        d.category === "filler" ||
        (d.category === "spelling" && d.suggestions.length === 1),
    ),
  );
  const tokenEstimate = estimateTokens(text);

  return {
    text,
    taskType,
    taskLabel: TASK_LABELS[taskType],
    detectedDomains,
    skippedCodeRegions: masked.length,
    wordCount: tokens.length,
    tokenEstimate,
    safeTokenSavings: Math.max(0, tokenEstimate - estimateTokens(safeFixedPrompt)),
    scores: { overall, clarity, precision, structure, actionability },
    counts,
    diagnostics: selected,
    docChecks,
    safeFixedPrompt,
    rewrittenPrompt,
    elapsedMs: Math.round((nowMs() - startMs) * 100) / 100,
  };
}
