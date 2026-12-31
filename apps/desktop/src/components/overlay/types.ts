import type {
  AnalysisReport,
  PromptDiagnostic,
  PromptTemplate,
  RewriteMode,
  SuggestionOption,
} from "@procab/engine";
import type { OverlayConfig, OverlayDockAlign, OverlayStage } from "@/lib/storage";

export const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const;
export const DOCK_SPRING = { type: "spring", stiffness: 520, damping: 38, mass: 0.68 } as const;
export const CARD_ENTER_SPRING = { type: "spring", stiffness: 520, damping: 36, mass: 0.72 } as const;
export const CARD_EXIT_EASE = { duration: 0.16, ease: SMOOTH_EASE } as const;
export const TAP_SPRING = { type: "spring", stiffness: 620, damping: 30 } as const;
export const LAYER_FADE = { duration: 0.12, ease: SMOOTH_EASE } as const;

export const DOCK_SIZE: Readonly<Record<"orb" | "pill", { w: number; h: number; r: number }>> = {
  orb: { w: 84, h: 36, r: 18 },
  pill: { w: 292, h: 52, r: 26 },
};

export const CARD_SIZE = { w: 606, h: 518, r: 26 } as const;

export const OVERLAY_AI_MODES: readonly { id: RewriteMode; label: string }[] = [
  { id: "surgical", label: "Surgical" },
  { id: "concise", label: "Concise" },
  { id: "structured_md", label: "Markdown" },
  { id: "structured_xml", label: "XML" },
  { id: "spec", label: "Spec" },
];

export interface OverlayMetrics {
  readonly hasText: boolean;
  readonly score: number;
  readonly scoreStrong: boolean;
  readonly redCount: number;
  readonly yellowCount: number;
  readonly greenCount: number;
  readonly fixCount: number;
  readonly badgeColor: string;
  readonly badgeFg: string;
}

export interface OverlayController {
  readonly isDesktop: boolean;
  readonly stage: OverlayStage;
  readonly dockAlign: OverlayDockAlign;
  readonly boxActive: boolean;
  readonly overlayConfig: OverlayConfig;
  readonly surfaceLabel: string;
  readonly hasLiveTarget: boolean;
  readonly prompt: string;
  readonly report: AnalysisReport;
  readonly templates: readonly PromptTemplate[];
  readonly visibleDiags: readonly PromptDiagnostic[];
  readonly topFixes: readonly PromptDiagnostic[];
  readonly metrics: OverlayMetrics;
  readonly activeDiagId: string | null;
  readonly focusNonce: number;
  readonly canUndo: boolean;
  readonly pulseSeq: number;
  readonly typingActive: boolean;
  readonly cardMounted: boolean;
  readonly cardVisible: boolean;
  readonly aiMode: RewriteMode;
  readonly aiBusy: boolean;
  readonly aiStreaming: boolean;
  readonly aiElapsed: number;
  readonly aiNote: string | null;
  readonly aiPreview: string | null;
  readonly setAiMode: (mode: RewriteMode) => void;
  readonly setActiveDiagId: (id: string | null) => void;
  readonly transitionToStage: (next: OverlayStage) => void;
  readonly handleSurfaceEnter: () => void;
  readonly handleSurfaceMove: () => void;
  readonly handleSurfaceLeave: () => void;
  readonly commitPrompt: (next: string, pushUndo?: boolean) => void;
  readonly handleApplySuggestion: (diag: PromptDiagnostic, sug: SuggestionOption) => void;
  readonly handleApplyInlineFix: (diag: PromptDiagnostic, sug: SuggestionOption) => Promise<void>;
  readonly handleDismiss: (diag: PromptDiagnostic) => void;
  readonly handleAddSpellWord: (word: string) => Promise<void>;
  readonly handleInsertTemplate: (tpl: PromptTemplate) => void;
  readonly handleIgnoreCurrentApp: () => Promise<void>;
  readonly handleCutRed: () => void;
  readonly handleAutoFix: () => void;
  readonly handleUndo: () => void;
  readonly handlePasteBack: (overrideText?: string) => Promise<void>;
  readonly handleCopyOnly: () => Promise<void>;
  readonly handleAiRewrite: () => Promise<void>;
  readonly handleCancelAi: () => void;
  readonly handleDropAiPreview: () => void;
  readonly handleToggleWatch: () => Promise<void>;
  readonly handleOpenStudio: () => Promise<void>;
}
