import { describe, expect, it } from "vitest";
import {
  analyzePrompt,
  extractPromptIntent,
  formatCloudIntentContext,
  formatCompactLocalContext,
  SEED_VOCAB,
  VocabIndex,
} from "@procab/engine";

const index = new VocabIndex(SEED_VOCAB);

describe("Engine 1 — Vibe-Coder Traps, Vocab, and Intent Brief", () => {
  it("flags vibe-coder traps (vague UI, unverified done, symptomless bug) and translates vibe phrases", () => {
    const prompt =
      "hey my login button doesnt work and freezes the ui when clicking twice, also make it look better and make sure it works";
    const report = analyzePrompt(prompt, index);
    const ruleIds = new Set(report.diagnostics.map((d) => d.ruleId));

    expect(ruleIds.has("vibe-subjective-ui")).toBe(true);
    expect(ruleIds.has("vibe-unverified-done")).toBe(true);
    expect(ruleIds.has("vocab:vibe-non-blocking")).toBe(true);

    const brief = extractPromptIntent(prompt, report, {
      stack: "React, TypeScript",
      targetAgent: "antigravity",
      audience: "beginner",
    });
    expect(brief.taskType).toBe("bug_fix");
    expect(brief.inferredStack).toContain("React");
    expect(brief.vibeUpgrades.length).toBeGreaterThanOrEqual(2);
    expect(formatCompactLocalContext(brief)).toContain("Task: Bug Fix");
    expect(formatCloudIntentContext(brief)).toContain("Beginner / Vibe Coder");
  });

  it("skips symptomless-bug warning once Expected/Actual repro is provided", () => {
    const withRepro =
      "Login button doesn't work in `src/Login.tsx`. Expected: redirects to /home. Actual: 401 loop.";
    const report = analyzePrompt(withRepro, index);
    expect(report.diagnostics.some((d) => d.ruleId === "vibe-symptomless-bug")).toBe(false);
    expect(report.docChecks.find((c) => c.id === "doc-anchor")?.status).toBe("pass");
  });

  it("warns on multi-feature mega-prompts missing a Plan-First Gate", () => {
    const mega =
      "Build a full app with authentication, a dashboard, stripe billing, database schema, and admin roles";
    const report = analyzePrompt(mega, index);
    const planCheck = report.docChecks.find((c) => c.id === "doc-plan-first");
    expect(planCheck?.status).toBe("warn");
    expect(planCheck?.insertSnippet).toContain("Plan first:");
  });
});
