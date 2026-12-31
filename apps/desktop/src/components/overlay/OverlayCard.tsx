import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  ClipboardPaste,
  Copy,
  Minimize2,
  Radio,
  Sparkles,
  Square,
  Undo2,
  Wand2,
} from "lucide-react";
import { PromptEditor } from "@/components/PromptEditor";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CARD_SIZE, type OverlayController } from "./types";

const CARD_PLACEHOLDER = "Type or paste a prompt — or focus any app text box to live-sync…";

interface OverlayCardProps {
  readonly ctrl: OverlayController;
}

export function OverlayCard({ ctrl }: OverlayCardProps) {
  const active = ctrl.stage === "card";
  const { metrics } = ctrl;

  return (
    <div
      style={{ width: CARD_SIZE.w, height: CARD_SIZE.h, borderRadius: CARD_SIZE.r }}
      className="flex flex-col overflow-hidden border-[2.5px] border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] shadow-[5px_6px_0px_#0D0D0D]"
    >
      {/* Top Drag Header */}
      <div
        className={cn(
          "flex shrink-0 items-center justify-between gap-2 border-b-[2.5px] border-[var(--ink)] bg-white px-4 py-2.5",
          active && "app-drag-region",
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <CrayonCursorMark size={26} className="shrink-0" />
          <span className="font-display max-w-[115px] truncate text-[12.5px] font-black uppercase tracking-tight text-[var(--ink)]">
            {ctrl.surfaceLabel || "PROCAB"}
          </span>
          <span
            className="rounded-full border-2 border-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-black tabular-nums text-white"
            style={{
              background: !metrics.hasText ? "#5A564F" : metrics.scoreStrong ? "#16A34A" : "#E61E14",
            }}
          >
            {metrics.hasText ? metrics.score : "--"}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[var(--red)] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
            {metrics.redCount} REM
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[#FFD600] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[#0D0D0D]">
            {metrics.yellowCount} CHG
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[#16A34A] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
            {metrics.greenCount} GOOD
          </span>
        </div>

        <div className="app-no-drag flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void ctrl.handleToggleWatch()}
            className={cn(
              "inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border-2 border-[var(--ink)] px-2 font-mono text-[9px] font-black uppercase transition",
              ctrl.overlayConfig.liveFocusWatch
                ? "bg-[var(--ink)] text-white"
                : "bg-[var(--paper-dim)] text-[var(--ink)]",
            )}
            aria-label="Toggle live text-box watch"
          >
            <Radio className="h-3 w-3" />
            {ctrl.overlayConfig.liveFocusWatch ? "LIVE" : "OFF"}
          </button>
          <Button
            variant="secondary"
            size="sm"
            className="h-6 rounded-full px-2.5 text-[9px]"
            onClick={() => void ctrl.handleOpenStudio()}
            aria-label="Open full Procab Studio"
          >
            Studio
            <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 rounded-full"
            onClick={() => ctrl.transitionToStage("pill")}
            aria-label="Collapse to status pill"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Status notice bar */}
      <AnimatePresence>
        {ctrl.aiNote && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="flex shrink-0 items-center justify-between overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--ink)] px-4 py-1 font-mono text-[9.5px] font-black uppercase tracking-wider text-white"
          >
            <span>{ctrl.aiNote}</span>
            {ctrl.aiBusy && (
              <button
                type="button"
                onClick={ctrl.handleCancelAi}
                className="cursor-pointer rounded-full border border-white px-2 py-0.5 text-[9px] hover:bg-[var(--red)]"
              >
                CANCEL ({ctrl.aiElapsed}S)
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline CodeMirror Prompt Editor */}
      <div className="app-no-drag m-3 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border-[2.5px] border-[var(--ink)] bg-white shadow-[3px_3px_0px_#0D0D0D]">
        <PromptEditor
          value={ctrl.prompt}
          diagnostics={ctrl.visibleDiags}
          activeId={ctrl.activeDiagId}
          autoFocusToken={ctrl.focusNonce}
          placeholderText={CARD_PLACEHOLDER}
          onChange={(next) => ctrl.commitPrompt(next, false)}
          onSelectDiag={ctrl.setActiveDiagId}
          onApplySuggestion={ctrl.handleApplySuggestion}
          onDismiss={ctrl.handleDismiss}
        />
      </div>

      {/* AI Rewrite Inline Preview */}
      {ctrl.aiPreview && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="app-no-drag mx-3 mb-2 rounded-2xl border-2 border-[var(--ink)] bg-white p-2.5 shadow-[3px_3px_0px_#16A34A]"
        >
          <div className="mb-1 flex items-center justify-between">
            <span className="rounded-full bg-[#16A34A] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
              AI Rewrite Ready
            </span>
            <div className="flex gap-1">
              {ctrl.isDesktop && (
                <Button
                  variant="primary"
                  size="sm"
                  className="h-5 rounded-full px-2.5 text-[9.5px]"
                  onClick={() => void ctrl.handlePasteBack(ctrl.aiPreview ?? undefined)}
                >
                  {ctrl.hasLiveTarget ? "Apply & Replace" : "Apply & Paste"}
                </Button>
              )}
              <Button
                variant="ink"
                size="sm"
                className="h-5 rounded-full px-2.5 text-[9.5px]"
                onClick={() => {
                  if (ctrl.aiPreview) ctrl.commitPrompt(ctrl.aiPreview, true);
                }}
              >
                Apply
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-5 rounded-full px-2 text-[9.5px]"
                onClick={ctrl.handleDropAiPreview}
              >
                Drop
              </Button>
            </div>
          </div>
          <p className="max-h-28 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] font-semibold leading-relaxed text-[var(--ink)]">
            {ctrl.aiPreview}
          </p>
        </motion.div>
      )}

      {/* Up to 3 Guaranteed-Working Fix Rows */}
      {!ctrl.aiPreview && ctrl.topFixes.length > 0 && (
        <div className="app-no-drag mx-3 mb-2 flex flex-col gap-1.5">
          {ctrl.topFixes.map((d) => {
            const firstSug = d.suggestions.find((s) => s.kind !== "hint" || Boolean(s.action))!;
            const isRemove = d.category === "filler";
            const isSpell = d.category === "spelling";
            return (
              <motion.div
                key={d.id}
                layout
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--ink)] bg-white px-2.5 py-1 text-[11px]"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={cn(
                      "shrink-0 rounded-full border border-[var(--ink)] px-1.5 font-mono text-[8.5px] font-black uppercase",
                      isRemove ? "bg-[var(--red)] text-white" : "bg-[#FFD600] text-[#0D0D0D]",
                    )}
                  >
                    {isRemove ? "REMOVE" : isSpell ? "SPELL" : "CHANGE"}
                  </span>
                  <span
                    className={cn(
                      "truncate font-mono font-bold",
                      isRemove ? "text-[var(--red)] line-through" : "text-[var(--ink)]",
                    )}
                  >
                    {d.original}
                  </span>
                  <span className="shrink-0 font-black text-[var(--ink)]">→</span>
                  <span className="truncate font-bold text-[var(--ink)]">{firstSug.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => ctrl.handleApplySuggestion(d, firstSug)}
                  className={cn(
                    "h-5 shrink-0 cursor-pointer rounded-full border-2 border-[var(--ink)] px-2.5 font-mono text-[9px] font-black uppercase shadow-[1.5px_1.5px_0px_#0D0D0D] transition hover:bg-[var(--ink)] hover:text-white",
                    isRemove ? "bg-[var(--red)] text-white" : "bg-[#FFD600] text-[#0D0D0D]",
                  )}
                >
                  {isRemove ? "CUT" : "FIX"}
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="app-no-drag flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-t-[2.5px] border-[var(--ink)] bg-white px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant={ctrl.aiBusy ? "danger" : "ai"}
            size="sm"
            className="rounded-full"
            disabled={!metrics.hasText && !ctrl.aiBusy}
            onClick={() => void ctrl.handleAiRewrite()}
          >
            {ctrl.aiBusy ? <Square className="h-2.5 w-2.5 fill-current" /> : <Sparkles className="h-3 w-3" />}
            {ctrl.aiBusy ? `Stop ${ctrl.aiElapsed}s` : "AI"}
          </Button>
          <Button variant="secondary" size="sm" className="rounded-full" onClick={ctrl.handleCutRed}>
            Cut Red
          </Button>
          <Button variant="secondary" size="sm" className="rounded-full" onClick={ctrl.handleAutoFix}>
            <Wand2 className="h-3 w-3" />
            Auto-fix
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            disabled={!ctrl.canUndo}
            onClick={ctrl.handleUndo}
            aria-label="Undo last edit"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          {ctrl.isDesktop && (
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full"
              onClick={() => void ctrl.handleCopyOnly()}
              aria-label="Copy and hide"
            >
              <Copy className="h-3 w-3" />
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            className="rounded-full"
            onClick={() => void (ctrl.isDesktop ? ctrl.handlePasteBack() : ctrl.handleCopyOnly())}
          >
            {ctrl.isDesktop ? <ClipboardPaste className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {ctrl.isDesktop ? (ctrl.hasLiveTarget ? "Replace In Box" : "Paste Back") : "Copy"}
          </Button>
        </div>
      </div>
    </div>
  );
}
