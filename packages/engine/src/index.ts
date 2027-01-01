export {
  AiConfigSchema,
  AiRewriteChangeSchema,
  AiRewriteResultSchema,
  NewVocabEntryInputSchema,
  VALID_DOMAIN_RE,
  VALID_ID_RE,
  VocabEntrySchema,
} from "./types";

export type {
  AiConfig,
  AiRewriteResult,
  AnalysisReport,
  AnalyzeOptions,
  AudienceLevel,
  DiagnosticCategory,
  DiagnosticSeverity,
  DocCheck,
  DomainCount,
  DomainScore,
  HistoryItem,
  NewVocabEntryInput,
  PromptContextProfile,
  PromptDiagnostic,
  PromptIntentBrief,
  PromptIntentUpgrade,
  RewriteMode,
  ScoreBreakdown,
  StoreStats,
  SuggestionOption,
  TargetAgent,
  TaskType,
  VocabEntry,
} from "./types";

export {
  DEFAULT_CONTEXT_PROFILE,
  extractPromptIntent,
  formatCloudIntentContext,
  formatCompactLocalContext,
} from "./intent";

export {
  analyzePrompt,
  detectTaskType,
  estimateTokens,
  looksLikeGibberish,
  structurePrompt,
  VocabIndex,
} from "./analyzer";

export { runInlineLintRules } from "./lintRules";
export { blankMaskedRanges, findMaskedRanges, isOverlappingMasked, tokenizeUnmasked } from "./mask";
export { cleanReplacementTerm, lightStem, matchCase, normalizePhrase, normalizeToken, similarityRatio, slugify } from "./stem";
export {
  AiClientError,
  auditRewriteOutput,
  buildProcabModelfile,
  chooseOllamaModel,
  classifyOllamaModel,
  cleanRewriteText,
  CLOUD_PROVIDER_PRESETS,
  createProcabOllamaModel,
  isRewriteCapable,
  listOllamaModels,
  PROCAB_CUSTOM_MODEL_NAME,
  PROCAB_LOCAL_SYSTEM_PROMPT,
  rewriteWithAi,
  stripThinkingBlocks,
  warmOllamaModel,
} from "./ollama";
export type { CloudProviderPreset, OllamaModelTier } from "./ollama";
export { buildSpellingDiagnostics, collectVocabWords, createSpellChecker, editDistance, rankSuggestions } from "./spell";
export type { SpellChecker } from "./spell";
export {
  extractHostFromUrl,
  formatSurfaceLabel,
  isAiOrCodingSurface,
  isCodingAgentSurface,
  isIgnoredFieldMeta,
  isPlaceholderEcho,
  looksLikePrompt,
  looksLikeScreenDump,
} from "./promptFilter";
export type { FocusMeta } from "./promptFilter";
export {
  makeTemplateId,
  NewPromptTemplateInputSchema,
  PromptTemplateSchema,
  SEED_TEMPLATES,
} from "./templates";
export type { NewPromptTemplateInput, PromptTemplate } from "./templates";
export { SEED_VOCAB } from "./vocab";
