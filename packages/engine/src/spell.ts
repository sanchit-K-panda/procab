import nspell from "nspell";
import type { Token } from "./mask";
import { TECH_WORDS } from "./techWords";
import type { PromptDiagnostic, SuggestionOption, VocabEntry } from "./types";

/**
 * Offline spelling layer (Hunspell dictionary via `nspell`) with a programming-aware allowlist.
 * The engine stays pure: callers inject the `.aff` / `.dic` text (Vite `?raw` in the app, `fs` in tests).
 */
export interface SpellChecker {
  isCorrect(word: string): boolean;
  suggest(word: string): readonly string[];
  addWords(words: Iterable<string>): void;
}

const MIN_WORD_LENGTH = 3;
const MAX_HUNSPELL_SUGGEST_LEN = 12;
const MIN_COMPOUND_WORD_LEN = 12;
const MIN_COMPOUND_PART_LEN = 4;
const MAX_ACRONYM_LENGTH = 8;
const MAX_SUGGESTIONS = 4;
const MAX_SPELLING_DIAGNOSTICS = 40;
const MAX_UNIQUE_SUGGESTION_LOOKUPS = 12;

const WORD_RE = /[A-Za-z]{2,}/g;
const NEIGHBOR_PATH_CHARS = new Set(["/", "\\", "@", "#", "$", "_", "~"]);

const BRITISH_TO_AMERICAN: readonly (readonly [RegExp, string])[] = [
  [/our(s|ed|ing|ful|able)?$/, "or$1"],
  [/ise(s|d)?$/, "ize$1"],
  [/ising$/, "izing"],
  [/isation(s)?$/, "ization$1"],
  [/yse(s|d)?$/, "yze$1"],
  [/ysing$/, "yzing"],
  [/tre(s)?$/, "ter$1"],
  [/ogue(s)?$/, "og$1"],
  [/ence$/, "ense"],
  [/lled$/, "led"],
  [/lling$/, "ling"],
  [/grey/, "gray"],
];

/** Every alphabetic word used by vocab terms, triggers and context cues (so `debounce` is never "misspelled"). */
export function collectVocabWords(entries: readonly VocabEntry[]): string[] {
  const words = new Set<string>();
  const add = (phrase: string): void => {
    for (const m of phrase.matchAll(WORD_RE)) words.add(m[0].toLowerCase());
  };
  for (const entry of entries) {
    add(entry.term);
    for (const t of entry.triggers) add(t);
    for (const k of entry.context_keywords) add(k);
  }
  return [...words];
}

function allowCandidates(lower: string): string[] {
  return [
    lower,
    lower.replace(/['\u2019]s$/, ""),
    lower.replace(/(?:es|s)$/, ""),
    lower.replace(/(?:ed|d)$/, ""),
    lower.replace(/ing$/, ""),
    lower.replace(/ing$/, "e"),
    lower.replace(/(?:ers|er)$/, ""),
    lower.replace(/ly$/, ""),
  ];
}

/** Damerau-Levenshtein (optimal string alignment): a swapped pair of letters costs 1. */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) (d[i] as number[])[0] = i;
  for (let j = 0; j < cols; j += 1) (d[0] as number[])[j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const row = d[i] as number[];
      const prev = d[i - 1] as number[];
      let best = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, ((d[i - 2] as number[])[j - 2] ?? 0) + 1);
      }
      row[j] = best;
    }
  }
  return (d[a.length] as number[])[b.length] ?? 0;
}

function commonPrefixLength(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
}

/** People rarely typo the first letters, so near-ties favour a shared prefix, then Hunspell's own order. */
export function rankSuggestions(word: string, candidates: readonly string[]): string[] {
  const lower = word.toLowerCase();
  return candidates
    .map((candidate, order) => ({
      candidate,
      order,
      distance: editDistance(lower, candidate.toLowerCase()),
      prefix: commonPrefixLength(lower, candidate.toLowerCase()),
    }))
    .sort((x, y) => x.distance - y.distance || y.prefix - x.prefix || x.order - y.order)
    .map((x) => x.candidate);
}

export function createSpellChecker(aff: string, dic: string, extraWords: Iterable<string> = []): SpellChecker {
  const dictionary = nspell(aff, dic);
  const allow = new Set<string>(TECH_WORDS);
  for (const w of extraWords) allow.add(w.toLowerCase());

  const correctCache = new Map<string, boolean>();
  const suggestCache = new Map<string, readonly string[]>();

  const isAllowed = (lower: string): boolean => allowCandidates(lower).some((c) => c.length > 0 && allow.has(c));

  const dictionaryAccepts = (word: string): boolean => {
    const lower = word.toLowerCase();
    if (dictionary.correct(word) || dictionary.correct(lower)) return true;
    const capitalized = lower.charAt(0).toUpperCase() + lower.slice(1);
    return dictionary.correct(capitalized);
  };

  const britishAccepted = (lower: string): boolean =>
    BRITISH_TO_AMERICAN.some(([re, repl]) => re.test(lower) && dictionary.correct(lower.replace(re, repl)));

  const check = (word: string): boolean => {
    const lower = word.toLowerCase();
    if (dictionaryAccepts(word) || isAllowed(lower) || britishAccepted(lower)) return true;
    if (word.includes("-")) return word.split("-").every((part) => part.length === 0 || check(part));
    return false;
  };

  return {
    isCorrect(word) {
      const cached = correctCache.get(word);
      if (cached !== undefined) return cached;
      const ok = check(word);
      correctCache.set(word, ok);
      return ok;
    },
    suggest(word) {
      const cached = suggestCache.get(word);
      if (cached) return cached;

      // Instant (~0.2 ms) compound-word split check on long concatenated tokens (e.g. "procabtextbox" -> "procab textbox")
      // avoids stalling 60-150 ms inside Hunspell while never false-splitting normal 7-10 char typos ("studion", "transitons").
      const splitMatches: string[] = [];
      if (word.length >= MIN_COMPOUND_WORD_LEN && word.length <= 28 && !word.includes("-")) {
        for (let i = MIN_COMPOUND_PART_LEN; i <= word.length - MIN_COMPOUND_PART_LEN; i += 1) {
          const left = word.slice(0, i);
          const right = word.slice(i);
          if (check(left) && check(right)) {
            splitMatches.push(`${left} ${right}`);
            break;
          }
        }
      }

      const hunspell =
        splitMatches.length === 0 && word.length <= MAX_HUNSPELL_SUGGEST_LEN
          ? rankSuggestions(
              word,
              dictionary.suggest(word).filter((s) => s.toLowerCase() !== word.toLowerCase()),
            )
          : [];
      const out = [...splitMatches, ...hunspell].slice(0, MAX_SUGGESTIONS);
      suggestCache.set(word, out);
      return out;
    },
    addWords(words) {
      for (const w of words) allow.add(w.toLowerCase());
      correctCache.clear();
    },
  };
}

function isCodeLikeToken(raw: string): boolean {
  if (raw.length < MIN_WORD_LENGTH) return true;
  if (/\d/.test(raw)) return true;
  if (raw === raw.toUpperCase() && raw.length <= MAX_ACRONYM_LENGTH) return true;
  return /[a-z][A-Z]/.test(raw);
}

function touchesPathOrIdentifier(text: string, token: Token): boolean {
  const prev = text[token.start - 1] ?? "";
  const next = text[token.end] ?? "";
  const afterNext = text[token.end + 1] ?? "";
  if (NEIGHBOR_PATH_CHARS.has(prev) || NEIGHBOR_PATH_CHARS.has(next)) return true;
  if (prev === "." && /[A-Za-z0-9]/.test(text[token.start - 2] ?? "")) return true;
  if (next === "." && /[A-Za-z0-9]/.test(afterNext)) return true;
  return next === "(";
}

export interface SpellingScanOptions {
  /** When false (default for live typing) the word still being typed at the very end is not flagged. */
  readonly includeTrailingWord: boolean;
}

export function buildSpellingDiagnostics(
  text: string,
  tokens: readonly Token[],
  checker: SpellChecker,
  options: SpellingScanOptions,
): PromptDiagnostic[] {
  const diagnostics: PromptDiagnostic[] = [];
  const lookedUp = new Set<string>();

  for (const token of tokens) {
    if (diagnostics.length >= MAX_SPELLING_DIAGNOSTICS) break;
    if (isCodeLikeToken(token.raw) || touchesPathOrIdentifier(text, token)) continue;
    if (!options.includeTrailingWord && token.end === text.length) continue;
    if (checker.isCorrect(token.raw)) continue;

    const key = token.raw.toLowerCase();
    const canLookupSuggestions = lookedUp.has(key) || lookedUp.size < MAX_UNIQUE_SUGGESTION_LOOKUPS;
    if (canLookupSuggestions) lookedUp.add(key);

    const suggestions: SuggestionOption[] = canLookupSuggestions
      ? checker.suggest(token.raw).map((word) => ({
          label: word,
          replacement: word,
          detail: `Spelling fix for "${token.raw}"`,
          kind: "replace",
          matchKind: "exact",
        }))
      : [];

    diagnostics.push({
      id: `spell-${token.start}-${token.raw.toLowerCase()}`,
      start: token.start,
      end: token.end,
      original: token.raw,
      category: "spelling",
      severity: "warning",
      ruleId: `spell:${key}`,
      title: `Spelling: "${token.raw}"`,
      message:
        suggestions.length > 0
          ? `Not in the dictionary. Did you mean "${suggestions[0]?.label ?? ""}"?`
          : "Unrecognized word or random text. Replace with a valid word or add it to your dictionary.",
      suggestions,
      contrast: "",
      exampleBefore: "",
      exampleAfter: "",
      score: 62,
    });
  }
  return diagnostics;
}
