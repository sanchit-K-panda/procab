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
  DiagnosticCategory,
  DiagnosticSeverity,
  DocCheck,
  DomainCount,
  DomainScore,
  HistoryItem,
  NewVocabEntryInput,
  PromptDiagnostic,
  RewriteMode,
  ScoreBreakdown,
  StoreStats,
  SuggestionOption,
  TaskType,
  VocabEntry,
} from "./types";

export {
  analyzePrompt,
  detectTaskType,
  estimateTokens,
  structurePrompt,
  VocabIndex,
} from "./analyzer";

export { runInlineLintRules } from "./lintRules";
export { blankMaskedRanges, findMaskedRanges, isOverlappingMasked, tokenizeUnmasked } from "./mask";
export { cleanReplacementTerm, lightStem, matchCase, normalizePhrase, normalizeToken, similarityRatio, slugify } from "./stem";
export { AiClientError, chooseOllamaModel, cleanRewriteText, listOllamaModels, rewriteWithAi, warmOllamaModel } from "./ollama";
export { buildSpellingDiagnostics, collectVocabWords, createSpellChecker, editDistance, rankSuggestions } from "./spell";
export type { SpellChecker } from "./spell";
export {
  formatSurfaceLabel,
  isAiOrCodingSurface,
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
