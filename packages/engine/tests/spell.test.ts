import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  analyzePrompt,
  collectVocabWords,
  createSpellChecker,
  editDistance,
  rankSuggestions,
  SEED_VOCAB,
  VocabIndex,
  type SpellChecker,
} from "@procab/engine";

const read = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../node_modules/dictionary-en/${name}`, import.meta.url)), "utf8");

let spell: SpellChecker;
const index = new VocabIndex(SEED_VOCAB);

beforeAll(() => {
  spell = createSpellChecker(read("index.aff"), read("index.dic"), collectVocabWords(SEED_VOCAB));
});

const spelled = (text: string, includeTrailing = true): string[] =>
  analyzePrompt(text, index, { spell, spellIncludeTrailing: includeTrailing, showStrengths: false })
    .diagnostics.filter((d) => d.category === "spelling")
    .map((d) => d.original);

describe("spell checker", () => {
  it("flags the real typos from a live prompt", () => {
    const found = spelled(
      "the swtitching between the orb and the studion, the trasitions are unreaiable and i need reasearch. ",
    );
    expect(found).toEqual(expect.arrayContaining(["swtitching", "studion", "trasitions", "unreaiable", "reasearch"]));
  });

  it("does not flag programming words, brands, acronyms, paths, camelCase, numbers or code spans", () => {
    const text =
      "Debounce the Ollama request in `swtitching.ts`, keep useState and TypeScript strict, " +
      "read src/lib/foo.ts, call API v2 over HTTP with 1.5b params, memoize, and refactor the laggy jittery orb. ";
    expect(spelled(text)).toEqual([]);
  });

  it("accepts British spellings and hyphenated compounds", () => {
    expect(spelled("The colour and behaviour of the optimised, state-of-the-art centre. ")).toEqual([]);
  });

  it("learns user vocabulary through addWords", () => {
    const local = createSpellChecker(read("index.aff"), read("index.dic"));
    expect(local.isCorrect("zorblax")).toBe(false);
    local.addWords(["Zorblax"]);
    expect(local.isCorrect("zorblax")).toBe(true);
  });

  it("skips the word still being typed unless asked to include it", () => {
    expect(spelled("fix the studion", false)).toEqual([]);
    expect(spelled("fix the studion", true)).toEqual(["studion"]);
  });

  it("returns exact offsets so a replacement lands on the right characters", () => {
    const text = "make the transitons smooth. ";
    const diag = analyzePrompt(text, index, { spell, showStrengths: false }).diagnostics.find(
      (d) => d.category === "spelling",
    );
    expect(diag).toBeDefined();
    expect(text.slice(diag!.start, diag!.end)).toBe("transitons");
    expect(diag!.suggestions.map((s) => s.label)).toContain("transitions");
  });

  it("ranks the same-prefix, nearest word first", () => {
    expect(spell.suggest("swtitching")[0]).toBe("switching");
    expect(spell.suggest("reasearch")[0]).toBe("research");
  });

  it("measures a swapped letter pair as one edit", () => {
    expect(editDistance("form", "from")).toBe(1);
    expect(editDistance("", "abc")).toBe(3);
    expect(rankSuggestions("teh", ["ten", "the"])[0]).toBe("ten");
  });

  it("auto-fixes only unambiguous spelling and leaves ambiguous ones for the user", () => {
    const report = analyzePrompt("do the reasearch on the studion now. ", index, { spell, showStrengths: false });
    expect(report.rewrittenPrompt).toContain("research");
    expect(report.rewrittenPrompt).toContain("studion");
    expect(report.counts.spelling).toBe(2);
  });

  it("splits missing-space compound words like 'procabtextbox' instantly without stalling Hunspell", () => {
    const t0 = performance.now();
    const out = spell.suggest("procabtextbox");
    const elapsed = performance.now() - t0;
    expect(out[0]).toBe("procab textbox");
    expect(elapsed).toBeLessThan(15);
  });

  it("is a no-op without a spell checker and on empty input", () => {
    expect(analyzePrompt("the studion is laggy. ", index, { showStrengths: false }).counts.spelling).toBe(0);
    expect(analyzePrompt("", index, { spell }).counts.spelling).toBe(0);
  });

  it("flags long unrecognized gibberish words even when Hunspell returns zero suggestions", () => {
    const mash =
      "dalfjda;lkjf adslkjf\nldskjflaskdfjaslkdfjdsal;kfjdsalfkjdsfkljdslfkjdslkjfladsjf\nlksjfew[afjiopiojdalkfjaeif[aeijfalkw ";
    const report = analyzePrompt(mash, index, { spell, spellIncludeTrailing: true, showStrengths: false });
    expect(report.counts.spelling).toBeGreaterThanOrEqual(4);
    expect(report.scores.overall).toBeLessThanOrEqual(25);
  });

  it("keeps flagging unique unknown words past 12", () => {
    const words = Array.from({ length: 15 }, (_, i) => `zqxj${String.fromCharCode(97 + i)}vkmp`).join(" ") + " ";
    const report = analyzePrompt(words, index, { spell, spellIncludeTrailing: true, showStrengths: false });
    expect(report.counts.spelling).toBe(15);
  });
});
