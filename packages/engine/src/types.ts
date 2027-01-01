import { z } from "zod";

import type { SpellChecker } from "./spell";

export const VALID_ID_RE = /^[a-z0-9][a-z0-9_-]{1,79}$/;
export const VALID_DOMAIN_RE = /^[a-z][a-z0-9_-]{1,39}$/;

export const VocabEntrySchema = z.object({
  id: z.string().regex(VALID_ID_RE, "Use lowercase letters, digits, '-' or '_' (2-80 chars)."),
  term: z.string().trim().min(1).max(120),
  triggers: z.array(z.string().trim().min(1).max(120)).min(1),
  domains: z.array(z.string().trim().toLowerCase().regex(VALID_DOMAIN_RE)).min(1),
  context_keywords: z.array(z.string().trim().toLowerCase().min(1)).default([]),
  definition: z.string().trim().min(1).max(500),
  contrast: z.string().trim().max(500).default(""),
  example_before: z.string().trim().max(500).default(""),
  example_after: z.string().trim().max(500).default(""),
  priority: z.number().int().min(1).max(10).default(5),
  source: z.enum(["seed", "user"]).default("seed"),
});

export type VocabEntry = z.infer<typeof VocabEntrySchema>;

export const NewVocabEntryInputSchema = z.object({
  id: z.string().trim().optional(),
  term: z.string().trim().min(1).max(120),
  triggers: z.array(z.string().trim().min(1).max(120)).min(1),
  domains: z.array(z.string().trim().toLowerCase().regex(VALID_DOMAIN_RE)).min(1),
  context_keywords: z.array(z.string().trim().toLowerCase().min(1)).default([]),
  definition: z.string().trim().min(1).max(500),
  contrast: z.string().trim().max(500).default(""),
  example_before: z.string().trim().max(500).default(""),
  example_after: z.string().trim().max(500).default(""),
  priority: z.number().int().min(1).max(10).default(8),
});

export type NewVocabEntryInput = z.infer<typeof NewVocabEntryInputSchema>;

export type DiagnosticCategory = "vocab" | "ambiguous" | "filler" | "structure" | "strength" | "spelling";
export type DiagnosticSeverity = "error" | "warning" | "info" | "positive";
export type TaskType = "bug_fix" | "refactor" | "performance" | "testing" | "architecture" | "planning" | "feature" | "general";
export type RewriteMode = "surgical" | "concise" | "structured_md" | "structured_xml" | "spec";
export type TargetAgent = "auto" | "antigravity" | "cursor" | "claude_code" | "chatgpt" | "copilot";
export type AudienceLevel = "beginner" | "pro";

export interface PromptContextProfile {
  readonly stack: string;
  readonly targetAgent: TargetAgent;
  readonly audience: AudienceLevel;
}

export interface PromptIntentUpgrade {
  readonly original: string;
  readonly technical: string;
  readonly why: string;
}

export interface PromptIntentBrief {
  readonly taskType: TaskType;
  readonly taskLabel: string;
  readonly inferredStack: readonly string[];
  readonly detectedDomains: readonly string[];
  readonly codeAnchors: readonly string[];
  readonly vibeUpgrades: readonly PromptIntentUpgrade[];
  readonly missingGuardrails: readonly string[];
  readonly detectedTraps: readonly string[];
  readonly targetAgent: TargetAgent;
  readonly audience: AudienceLevel;
}

export interface SuggestionOption {
  readonly label: string;
  readonly replacement: string;
  readonly detail: string;
  readonly kind: "replace" | "delete" | "hint";
  readonly action?: "structure_md" | "structure_xml";
  readonly contrast?: string;
  readonly score?: number;
  readonly matchKind?: "exact" | "stem" | "fuzzy";
  readonly domains?: readonly string[];
  readonly capitalizeNext?: boolean;
}

export interface PromptDiagnostic {
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly original: string;
  readonly category: DiagnosticCategory;
  readonly severity: DiagnosticSeverity;
  readonly ruleId: string;
  readonly title: string;
  readonly message: string;
  readonly suggestions: readonly SuggestionOption[];
  readonly contrast: string;
  readonly exampleBefore: string;
  readonly exampleAfter: string;
  readonly score: number;
}

export interface DocCheck {
  readonly id: string;
  readonly status: "pass" | "warn" | "info";
  readonly title: string;
  readonly tip: string;
  readonly insertSnippet?: string;
}

export interface DomainScore {
  readonly domain: string;
  readonly weight: number;
}

export interface ScoreBreakdown {
  readonly overall: number;
  readonly clarity: number;
  readonly precision: number;
  readonly structure: number;
  readonly actionability: number;
}

export interface AnalysisReport {
  readonly text: string;
  readonly taskType: TaskType;
  readonly taskLabel: string;
  readonly detectedDomains: readonly DomainScore[];
  readonly skippedCodeRegions: number;
  readonly wordCount: number;
  readonly tokenEstimate: number;
  readonly safeTokenSavings: number;
  readonly scores: ScoreBreakdown;
  readonly counts: Readonly<Record<DiagnosticCategory, number>>;
  readonly diagnostics: readonly PromptDiagnostic[];
  readonly docChecks: readonly DocCheck[];
  readonly safeFixedPrompt: string;
  readonly rewrittenPrompt: string;
  readonly elapsedMs: number;
}

export interface AnalyzeOptions {
  readonly domainHints?: readonly string[];
  readonly fuzzy?: boolean;
  readonly includeCode?: boolean;
  readonly showStrengths?: boolean;
  readonly maxCandidates?: number;
  readonly maxRunonWords?: number;
  /** Offline spell checker (see createSpellChecker). Omit to skip spelling diagnostics. */
  readonly spell?: SpellChecker;
  /** Also flag the word at the very end of the text (false while the user is still typing it). */
  readonly spellIncludeTrailing?: boolean;
}

export const AiConfigSchema = z.object({
  provider: z.enum(["ollama", "openai_compat", "off"]).default("ollama"),
  ollamaUrl: z.string().url().default("http://127.0.0.1:11434"),
  ollamaModel: z.string().trim().min(1).default("qwen2.5-coder:1.5b"),
  apiBaseUrl: z.string().trim().default("https://api.openai.com/v1"),
  apiModel: z.string().trim().default("gpt-4o-mini"),
  apiKey: z.string().default(""),
  timeoutMs: z.number().int().min(2000).max(180000).default(45000),
});

export type AiConfig = z.infer<typeof AiConfigSchema>;

export const AiRewriteChangeSchema = z.object({
  before: z.string(),
  after: z.string(),
  why: z.string(),
});

export const AiRewriteResultSchema = z.object({
  rewritten: z.string().min(1),
  summary: z.string().default(""),
  changes: z.array(AiRewriteChangeSchema).default([]),
});

export type AiRewriteResult = z.infer<typeof AiRewriteResultSchema> & {
  readonly model: string;
  readonly provider: "ollama" | "openai_compat";
  readonly elapsedMs: number;
  readonly warnings?: readonly string[];
};

export interface HistoryItem {
  readonly id: number;
  readonly prompt: string;
  readonly rewritten: string;
  readonly scoreOverall: number;
  readonly taskLabel: string;
  readonly createdAt: string;
}

export interface DomainCount {
  readonly domain: string;
  readonly count: number;
}

export interface StoreStats {
  readonly entries: number;
  readonly seedEntries: number;
  readonly userEntries: number;
  readonly triggers: number;
  readonly historyCount: number;
  readonly avgScore: number;
  readonly domains: readonly DomainCount[];
}
