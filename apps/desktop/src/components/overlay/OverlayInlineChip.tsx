import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import type { PromptDiagnostic, SuggestionOption } from "@procab/engine";
import { cn } from "@/lib/utils";
import { SMOOTH_EASE } from "./types";

interface OverlayInlineChipProps {
  readonly visible: boolean;
  readonly diagnostic: PromptDiagnostic | null;
  readonly align: "left" | "center" | "right";
  readonly onApply: (diag: PromptDiagnostic, sug: SuggestionOption) => void;
  readonly onDismiss: (diag: PromptDiagnostic) => void;
  readonly onOpenCard: () => void;
}

/**
 * Compact 1-row Grammarly-style pop-up chip floating directly above the active
 * prompt box. Clicking Fix / Cut patches the focused app's text box in place
 * without opening the full Quick-Fix Card.
 */
export function OverlayInlineChip({
  visible,
  diagnostic,
  align,
  onApply,
  onDismiss,
  onOpenCard,
}: OverlayInlineChipProps) {
  const firstSug =
    diagnostic?.suggestions.find((s) => s.kind !== "hint" || Boolean(s.action)) ?? null;

  const isRemove = diagnostic?.category === "filler";
  const isStructure = diagnostic?.category === "structure";
  const isSpell = diagnostic?.category === "spelling";

  const badgeClass = isRemove
    ? "bg-[var(--red)] text-white"
    : isStructure
      ? "bg-[#2563EB] text-white"
      : "bg-[#FFD600] text-[#0D0D0D]";

  const badgeLabel = isRemove ? "REMOVE" : isStructure ? "CLARITY" : isSpell ? "SPELL" : "CHANGE";

  const alignClass =
    align === "right" ? "items-end" : align === "left" ? "items-start" : "items-center";

  return (
    <AnimatePresence>
      {visible && diagnostic && firstSug && (
        <motion.div
          key={diagnostic.id}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.96 }}
          transition={{ duration: 0.16, ease: SMOOTH_EASE }}
          className={cn("pointer-events-none flex w-full flex-col pb-1.5", alignClass)}
        >
          <div className="app-no-drag pointer-events-auto flex max-w-[360px] items-center gap-1.5 rounded-full border-[2px] border-[var(--ink)] bg-white py-1 pr-1.5 pl-1.5 text-[11px] text-[var(--ink)] shadow-[3px_3px_0px_#0D0D0D]">
            <span
              className={cn(
                "shrink-0 rounded-full border border-[var(--ink)] px-1.5 py-0.5 font-mono text-[8.5px] font-black uppercase leading-none",
                badgeClass,
              )}
            >
              {badgeLabel}
            </span>

            <button
              type="button"
              onClick={onOpenCard}
              className="flex min-w-0 cursor-pointer items-center gap-1 truncate text-left"
              aria-label="Open full quick-fix editor for details"
            >
              <span
                className={cn(
                  "truncate font-mono text-[10.5px] font-bold",
                  isRemove ? "text-[var(--red)] line-through" : "text-[var(--ink)]",
                )}
              >
                {diagnostic.original}
              </span>
              {!isRemove && (
                <>
                  <span className="shrink-0 font-black text-[var(--ink-muted)]">→</span>
                  <span className="truncate font-bold text-[var(--ink)]">{firstSug.label}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onApply(diagnostic, firstSug)}
              className={cn(
                "h-5 shrink-0 cursor-pointer rounded-full border-[1.5px] border-[var(--ink)] px-2 font-mono text-[9px] font-black uppercase leading-none transition hover:bg-[var(--ink)] hover:text-white",
                badgeClass,
              )}
              aria-label={isRemove ? `Cut ${diagnostic.original}` : `Fix to ${firstSug.label}`}
            >
              {isRemove ? "CUT" : "FIX"}
            </button>

            <button
              type="button"
              onClick={() => onDismiss(diagnostic)}
              className="grid h-4 w-4 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--paper-dim)] hover:text-[var(--ink)]"
              aria-label="Dismiss inline suggestion"
            >
              <X className="h-3 w-3 stroke-[2.5]" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
