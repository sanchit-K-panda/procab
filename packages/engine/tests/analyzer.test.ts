import { describe, expect, it } from "vitest";
import {
  analyzePrompt,
  findMaskedRanges,
  SEED_VOCAB,
  similarityRatio,
  structurePrompt,
  VocabEntrySchema,
  VocabIndex,
} from "@procab/engine";

const index = new VocabIndex(SEED_VOCAB);

describe("SEED_VOCAB", () => {
  it("contains 270+ valid unique entries across domains", () => {
    expect(SEED_VOCAB.length).toBeGreaterThanOrEqual(270);
    const ids = new Set(SEED_VOCAB.map((e) => e.id));
    expect(ids.size).toBe(SEED_VOCAB.length);
  });
});

describe("findMaskedRanges", () => {
  it("masks fenced code blocks, inline backticks, and URLs without overlap", () => {
    const text =
      "Check `insert or update` and https://example.com/a?b=1\n```ts\n// remember the result\n```\nDone.";
    const ranges = findMaskedRanges(text);
    expect(ranges).toHaveLength(3);
    expect(text.slice(ranges[0]!.start, ranges[0]!.end)).toBe("`insert or update`");
    expect(text.slice(ranges[1]!.start, ranges[1]!.end)).toBe("https://example.com/a?b=1");
    expect(text.slice(ranges[2]!.start, ranges[2]!.end)).toContain("remember the result");
  });
});

describe("analyzePrompt", () => {
  it("handles empty and whitespace-only prompts cleanly", () => {
    const res = analyzePrompt("   \n\t ", index);
    expect(res.diagnostics).toEqual([]);
    expect(res.wordCount).toBe(0);
    expect(res.scores.overall).toBe(0);
  });

  it("detects vocab, filler, ambiguous, structure, and strength spans non-overlapping", () => {
    const prompt =
      "Hey, can you please maybe wait until user stops typing before calling the search API? " +
      "It should be robust and fast, and handle errors, etc. Use idempotent endpoints.";
    const res = analyzePrompt(prompt, index);
    const cats = new Set(res.diagnostics.map((d) => d.category));
    expect(cats.has("vocab")).toBe(true);
    expect(cats.has("filler")).toBe(true);
    expect(cats.has("ambiguous")).toBe(true);
    expect(cats.has("structure")).toBe(true);
    expect(cats.has("strength")).toBe(true);

    for (let i = 0; i < res.diagnostics.length; i += 1) {
      const curr = res.diagnostics[i]!;
      expect(prompt.slice(curr.start, curr.end)).toBe(curr.original);
      if (i > 0) {
        expect(res.diagnostics[i - 1]!.end).toBeLessThanOrEqual(curr.start);
      }
    }
    expect(res.safeTokenSavings).toBeGreaterThan(0);
  });

  it("never drops clarity when tightening a vague phrase into a crisp term", () => {
    const before = analyzePrompt(
      "Wait until user stops typing before calling the search API, please.",
      index,
    );
    const after = analyzePrompt("Debounce the search API, please.", index);
    expect(after.scores.clarity).toBeGreaterThanOrEqual(before.scores.clarity);
    expect(after.scores.precision).toBeGreaterThan(before.scores.precision);
  });

  it("matches apostrophe-free contractions and curly apostrophes", () => {
    const res = analyzePrompt(
      "Please dont put variables in sql string and don\u2019t compute twice.",
      index,
    );
    const titles = res.diagnostics.map((d) => d.suggestions[0]?.label);
    expect(titles).toContain("parameterized query");
    expect(titles).toContain("memoize");
  });

  it("suppresses self-recommendations when the term already appears", () => {
    const res = analyzePrompt("Please memoize this pure function so we don't compute twice.", index);
    expect(res.diagnostics.some((d) => d.ruleId === "vocab:perf-memoize")).toBe(false);
    expect(res.diagnostics.some((d) => d.ruleId === "strength:perf-memoize")).toBe(true);
  });

  it("ranks competing entries by prompt context and explicit domain hints", () => {
    const e1 = VocabEntrySchema.parse({
      id: "cmp-persist",
      term: "persist",
      triggers: ["store it"],
      domains: ["database"],
      context_keywords: ["sql", "table", "restart"],
      definition: "Save durably.",
      priority: 5,
    });
    const e2 = VocabEntrySchema.parse({
      id: "cmp-cache",
      term: "cache",
      triggers: ["store it"],
      domains: ["performance"],
      context_keywords: ["redis", "memory", "ttl"],
      definition: "Save temporarily.",
      priority: 5,
    });
    const customIndex = new VocabIndex([e1, e2]);
    const db = analyzePrompt("store it in the SQL table across restart", customIndex);
    expect(db.diagnostics[0]?.suggestions[0]?.label).toBe("persist");

    const perf = analyzePrompt("store it in redis memory with ttl", customIndex);
    expect(perf.diagnostics[0]?.suggestions[0]?.label).toBe("cache");

    const hinted = analyzePrompt("store it now", customIndex, { domainHints: ["database"] });
    expect(hinted.diagnostics[0]?.suggestions[0]?.label).toBe("persist");
  });

  it("skips masked code blocks and respects quantified speed & positive framing", () => {
    const text =
      "Optimize to stay fast under 200ms p95 latency. " +
      "Don't use global state; instead use pure functions and run pytest.\n" +
      "```text\nPlease make it robust and wait before calling etc.\n```";
    const res = analyzePrompt(text, index);
    expect(res.skippedCodeRegions).toBe(1);
    const rules = new Set(res.diagnostics.map((d) => d.ruleId));
    expect(rules.has("ambig-fast")).toBe(false);
    expect(rules.has("struct-negative-only")).toBe(false);
    expect(res.diagnostics.some((d) => d.category === "ambiguous")).toBe(false);
  });

  it("catches minor typos only when fuzzy mode is enabled", () => {
    const text = "Please insert or updtae the row in the SQL table.";
    const strict = analyzePrompt(text, index, { fuzzy: false });
    expect(strict.diagnostics.some((d) => d.ruleId === "vocab:db-upsert")).toBe(false);

    const fuzzy = analyzePrompt(text, index, { fuzzy: true });
    expect(fuzzy.diagnostics.some((d) => d.ruleId === "vocab:db-upsert")).toBe(true);
    expect(similarityRatio("upsert", "upsert")).toBe(1);
  });

  it("flags bare 'Fix this!' as error and prioritizes it above vocab", () => {
    const res = analyzePrompt("Fix this!", index);
    expect(res.diagnostics[0]?.ruleId).toBe("struct-bare-pronoun-ask");
    expect(res.diagnostics[0]?.severity).toBe("error");
  });

  it("builds Markdown and XML structured prompt skeletons idempotently", () => {
    expect(structurePrompt("   ", "markdown")).toBe("");

    const mdOnce = structurePrompt("Fix the login crash on expired token", "markdown");
    const mdTwice = structurePrompt(mdOnce, "markdown");
    expect(mdOnce).toContain("### Task");
    expect(mdOnce).toContain("### Reproduction");
    expect(mdOnce).toContain("### Verification");
    expect(mdTwice).toBe(mdOnce);
    expect(mdTwice.match(/### Output Format/g)).toHaveLength(1);

    const xmlOnce = structurePrompt("Fix the login crash on expired token", "xml");
    const xmlTwice = structurePrompt(xmlOnce, "xml");
    expect(xmlOnce).toContain("<task>");
    expect(xmlOnce).toContain("<constraints>");
    expect(xmlOnce).toContain("<verification>");
    expect(xmlTwice).toBe(xmlOnce);
    expect(xmlTwice.match(/<output_format>/g)).toHaveLength(1);
  });

  it("flags conversational lead-ins as red filler, highlights plural strengths green, and moves run-on advice to docChecks", () => {
    const prompt =
      "ok so we are going to make it overlay on all the apps like antigravity, claude on web or app or chatgpt " +
      "and we are going to recommend or suggest the readable with guard clauses, pure helpers, and strict types version there itself";
    const res = analyzePrompt(prompt, index);
    const rules = new Set(res.diagnostics.map((d) => d.ruleId));
    expect(rules.has("filler-conversational-lead")).toBe(true);
    expect(rules.has("filler-going-to")).toBe(true);
    expect(rules.has("ambig-redundant-doublet")).toBe(true);
    expect(rules.has("strength:guard-clauses")).toBe(true);
    expect(rules.has("strength:pure-helpers")).toBe(true);
    expect(rules.has("strength:strict-types")).toBe(true);
    // Inline word underlines must never suggest whole-prompt "Split & Structure (MD)" on random trailing words.
    expect(rules.has("struct-runon-sentence")).toBe(false);
    expect(res.docChecks.some((c) => c.id === "doc-runon")).toBe(true);
  });

  it("does not turn comparative 'better than' prose into awkward quality criteria", () => {
    const prompt = "Convert the logo to WebP or any format that is better than PNG.";
    const res = analyzePrompt(prompt, index);
    expect(res.diagnostics.some((d) => d.ruleId === "ambig-clean")).toBe(false);
  });

  it("classifies exploratory roadmap prompts as planning even with appended checklist blocks", () => {
    const raw =
      "so lets start with the remaining work that is remaining for prrocab studio what all we can add or improve in the app to match the fuctonality of grammerly in terms of our features";
    expect(analyzePrompt(raw, index).taskType).toBe("planning");

    const withChecklist =
      raw +
      "\n\nConstraints:\n- Minimal diff; keep unrelated code unchanged.\n- Non-goals: \n\nVerification:\n- Add tests covering the main path and boundary cases, and run the test suite.";
    expect(analyzePrompt(withChecklist, index).taskType).toBe("planning");

    expect(analyzePrompt("Add a search bar with debounce to the header", index).taskType).toBe("feature");
    expect(analyzePrompt("Write unit tests for parseConfig covering empty input", index).taskType).toBe("testing");
  });

  it("detects keyboard mash gibberish and caps its quality score below 25", () => {
    const mash =
      "dalfjda;lkjf adslkjf\nldskjflaskdfjaslkdfjdsal;kfjdsalfkjdsfkljdslfkjdslkjfladsjf\nlksjfew[afjiopiojdalkfjaeif[aeijfalkw";
    const res = analyzePrompt(mash, index);
    expect(res.scores.overall).toBeLessThanOrEqual(25);
    expect(analyzePrompt("Fix this!", index).scores.overall).toBeGreaterThan(25);
    expect(analyzePrompt("Check string strengths in parser.ts", index).scores.overall).toBeGreaterThan(25);
    expect(analyzePrompt("Refactor strcpy and sprintf", index).scores.overall).toBeGreaterThan(25);
    expect(analyzePrompt("Update downstream passphrase check", index).scores.overall).toBeGreaterThan(25);
    expect(analyzePrompt("qwertyuiop", index).scores.overall).toBeLessThanOrEqual(25);
    expect(analyzePrompt("xqzb wvkp", index).scores.overall).toBeLessThanOrEqual(25);
  });

  it("handles fenced YAML, heading variants, Expected/Actual, and planning priority", () => {
    const yaml = "Fix this YAML config:\n```yaml\nconstraints:\n  maxRetries: 3\n```";
    expect(analyzePrompt(yaml, index).taskType).toBe("bug_fix");
    expect(analyzePrompt("Audit our test coverage and list remaining work for the roadmap", index).taskType).toBe("planning");
    expect(analyzePrompt("What features are missing in our editor right now", index).taskType).toBe("planning");
    expect(analyzePrompt("what's left in our app\n\n## Constraints\n- Minimal diff.\n\n## Verification\n- Run tests.", index).taskType).toBe("planning");
    expect(analyzePrompt("Audit app\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.", index).taskType).toBe("planning");
  });
});
