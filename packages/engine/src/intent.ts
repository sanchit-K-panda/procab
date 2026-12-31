import type {
  AnalysisReport,
  AudienceLevel,
  PromptContextProfile,
  PromptIntentBrief,
  PromptIntentUpgrade,
  TargetAgent,
} from "./types";

export const DEFAULT_CONTEXT_PROFILE: PromptContextProfile = {
  stack: "",
  targetAgent: "auto",
  audience: "beginner",
};

const STACK_DETECTORS: readonly (readonly [string, RegExp])[] = [
  ["TypeScript", /\b(?:typescript|tsx?|tsconfig)\b/i],
  ["JavaScript", /\b(?:javascript|jsx?|node\.?js|esm)\b/i],
  ["React", /\b(?:react|useState|useEffect|jsx|tsx)\b/i],
  ["Next.js", /\bnext\.?js\b|\bapp router\b/i],
  ["Tailwind CSS", /\btailwind\b/i],
  ["Electron", /\belectron\b|\bipcMain\b|\bBrowserWindow\b/i],
  ["Python", /\b(?:python|pytest|fastapi|django|flask|pydantic)\b/i],
  ["FastAPI", /\bfastapi\b/i],
  ["PostgreSQL", /\bpostgres(?:ql)?\b/i],
  ["SQLite", /\bsqlite\b|\bsql\.js\b/i],
  ["SQL", /\bsql\b|\bselect\s+\*|\bmigration\b/i],
  ["Supabase", /\bsupabase\b/i],
  ["Prisma", /\bprisma\b/i],
  ["Redis", /\bredis\b/i],
  ["Rust", /\b(?:rust|cargo|tokio)\b/i],
  ["Go", /\b(?:golang|goroutine)\b/i],
  ["Docker", /\b(?:docker|dockerfile|kubernetes|k8s)\b/i],
  ["Vitest", /\bvitest\b/i],
  ["Playwright", /\bplaywright\b/i],
];

const FILE_OR_SYMBOL_RE = /`([^`\n]{2,80})`|(?:\b(?:src|apps|packages|components|pages|api|lib|utils)\/[A-Za-z0-9._/-]+)|\b[A-Za-z0-9_-]+\.(?:tsx?|jsx?|py|rs|go|sql|css|json|html|ps1|md|yml)\b/g;

function extractCodeAnchors(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  FILE_OR_SYMBOL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FILE_OR_SYMBOL_RE.exec(text)) !== null) {
    const token = (m[1] ?? m[0]).trim();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
    if (out.length >= 6) break;
  }
  return out;
}

function inferStack(text: string, profileStack: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  if (profileStack.trim()) {
    for (const part of profileStack.split(/[,/+]+/)) add(part);
  }
  for (const [label, re] of STACK_DETECTORS) {
    if (re.test(text)) add(label);
  }
  return out.slice(0, 6);
}

/**
 * Deterministically extracts structured developer intent from a rough prompt + Tier-1 report.
 * Shared across Engine 2 (compact grounding for 1.5B-3B Ollama) and Engine 3 (deep intent context for Cloud APIs).
 */
export function extractPromptIntent(
  prompt: string,
  report: AnalysisReport | null,
  profile?: Partial<PromptContextProfile>,
): PromptIntentBrief {
  const targetAgent: TargetAgent = profile?.targetAgent ?? "auto";
  const audience: AudienceLevel = profile?.audience ?? "beginner";
  const inferredStack = inferStack(prompt, profile?.stack ?? "");
  const codeAnchors = extractCodeAnchors(prompt);

  const vibeUpgrades: PromptIntentUpgrade[] = [];
  const detectedTraps: string[] = [];
  const seenUpgrades = new Set<string>();

  if (report) {
    for (const d of report.diagnostics) {
      if (d.ruleId.startsWith("vibe-") || d.ruleId === "struct-bare-pronoun-ask") {
        detectedTraps.push(d.title);
      }
      if (d.category === "vocab" || d.category === "ambiguous" || d.category === "spelling") {
        const top = d.suggestions.find((s) => s.kind === "replace");
        if (!top) continue;
        const key = `${d.original.toLowerCase()}->${top.label.toLowerCase()}`;
        if (seenUpgrades.has(key)) continue;
        seenUpgrades.add(key);
        vibeUpgrades.push({
          original: d.original,
          technical: top.label,
          why: d.message,
        });
        if (vibeUpgrades.length >= 5) break;
      }
    }
  }

  const missingGuardrails: string[] = [];
  if (report) {
    for (const c of report.docChecks) {
      if (c.status === "warn") {
        missingGuardrails.push(c.title);
      }
    }
  }

  return {
    taskType: report?.taskType ?? "general",
    taskLabel: report?.taskLabel ?? "General",
    inferredStack,
    detectedDomains: (report?.detectedDomains ?? []).slice(0, 3).map((d) => d.domain.replace(/_/g, " ")),
    codeAnchors,
    vibeUpgrades,
    missingGuardrails: missingGuardrails.slice(0, 4),
    detectedTraps: [...new Set(detectedTraps)].slice(0, 3),
    targetAgent,
    audience,
  };
}

/** Ultra-compact 2-4 line technical grounding for small local models (1.5B-3B) without risking header echoes. */
export function formatCompactLocalContext(brief: PromptIntentBrief): string {
  const parts: string[] = [];
  parts.push(`Task: ${brief.taskLabel}`);
  if (brief.inferredStack.length > 0) parts.push(`Stack: ${brief.inferredStack.join(", ")}`);
  if (brief.codeAnchors.length > 0) parts.push(`Keep verbatim: ${brief.codeAnchors.slice(0, 4).join(", ")}`);
  if (brief.vibeUpgrades.length > 0) {
    const swaps = brief.vibeUpgrades
      .slice(0, 3)
      .map((u) => `"${u.original}" => ${u.technical}`)
      .join("; ");
    parts.push(`Tech terms to apply: ${swaps}`);
  }
  if (brief.missingGuardrails.length > 0) {
    parts.push(`Add concise placeholders if missing: ${brief.missingGuardrails.slice(0, 2).join(", ")}`);
  }
  return parts.join(" | ");
}

const AGENT_STYLE_HINTS: Readonly<Record<TargetAgent, string>> = {
  auto: "General AI coding agent (clear imperative task, scope lock, verification command)",
  antigravity: "Antigravity IDE agent (explicit target files/symbols, minimal diff, run tests/typecheck to verify)",
  cursor: "Cursor Composer/Agent (pin `@file` anchors, strict scope boundaries, no unrelated refactors)",
  claude_code: "Claude Code CLI agent (XML or crisp Markdown sections, explicit verification command, plan-first for multi-file work)",
  chatgpt: "ChatGPT / Web LLM (self-contained context, explicit stack/versions, concrete output format)",
  copilot: "GitHub Copilot (tight file/symbol scope, explicit edge cases, unit test criteria)",
};

/** Rich structured intent brief for capable Cloud / BYO OpenAI-compatible APIs (Engine 3). */
export function formatCloudIntentContext(brief: PromptIntentBrief): string {
  const lines: string[] = [
    `Detected Task: ${brief.taskLabel} (${brief.taskType})`,
    `Target Coding Agent: ${AGENT_STYLE_HINTS[brief.targetAgent]}`,
    `User Experience Level: ${
      brief.audience === "beginner"
        ? "Beginner / Vibe Coder — write plain-English 'why' explanations in changes[] teaching WHY each technical upgrade makes the coding AI produce better code."
        : "Experienced Developer — keep 'why' explanations terse and high-signal."
    }`,
  ];
  if (brief.inferredStack.length > 0) {
    lines.push(`Tech Stack: ${brief.inferredStack.join(", ")}`);
  }
  if (brief.detectedDomains.length > 0) {
    lines.push(`Engineering Domains: ${brief.detectedDomains.join(", ")}`);
  }
  if (brief.codeAnchors.length > 0) {
    lines.push(`Protected Anchors (preserve verbatim): ${brief.codeAnchors.join(", ")}`);
  }
  if (brief.vibeUpgrades.length > 0) {
    lines.push(
      "Vibe-to-Engineering Upgrades detected:\n" +
        brief.vibeUpgrades.map((u) => `- "${u.original}" -> ${u.technical}`).join("\n"),
    );
  }
  if (brief.missingGuardrails.length > 0) {
    lines.push(`Missing Engineering Guardrails: ${brief.missingGuardrails.join("; ")}`);
  }
  if (brief.detectedTraps.length > 0) {
    lines.push(`Vibe-Coding Doom-Loop Risks to Fix: ${brief.detectedTraps.join("; ")}`);
  }
  return lines.join("\n");
}
