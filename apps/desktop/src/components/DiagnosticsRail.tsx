import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, BookOpen, Check, ChevronDown, Info, Plus, X } from "lucide-react";
import type { AudienceLevel, DiagnosticCategory, DocCheck, PromptDiagnostic, SuggestionOption } from "@procab/engine";
import type { FilterCategory } from "@/store/useProcabStore";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { cn, renderRichNodes } from "@/lib/utils";

type SimpleGroup = "remove" | "change" | "good";

const SLIDE_SPRING = { type: "spring", stiffness: 460, damping: 32, mass: 0.7 } as const;

function groupOf(category: DiagnosticCategory): SimpleGroup {
  if (category === "filler") return "remove";
  if (category === "strength") return "good";
  return "change";
}

function matchesFilter(category: DiagnosticCategory, filter: FilterCategory): boolean {
  if (filter === "all") return true;
  if (filter === "remove" || filter === "change" || filter === "good") {
    return groupOf(category) === filter;
  }
  return category === filter;
}

function formatActionLabel(label: string, kind: SuggestionOption["kind"]): string {
  if (kind === "delete") {
    return /^cut\b|^remove\b|^drop\b/i.test(label.trim()) ? label : `Remove ${label}`;
  }
  return label;
}

// Editorial paper-slip accents: clean header tint + stamp chip (zero thick AI left-border stripes!).
const GROUP_META: Readonly<
  Record<SimpleGroup, { headerBg: string; badge: string; label: string; dot: string; activeShadow: string }>
> = {
  remove: {
    headerBg: "bg-[#E61E14]/[0.07]",
    badge: "bg-[var(--red)] text-white border-[var(--ink)]",
    label: "Remove",
    dot: "bg-[var(--red)]",
    activeShadow: "4px 4px 0px #E61E14",
  },
  change: {
    headerBg: "bg-[#FFD600]/[0.20]",
    badge: "bg-[#FFD600] text-[#0D0D0D] border-[var(--ink)]",
    label: "Change",
    dot: "bg-[#FFD600]",
    activeShadow: "4px 4px 0px #0D0D0D",
  },
  good: {
    headerBg: "bg-[#16A34A]/[0.10]",
    badge: "bg-[#16A34A] text-white border-[var(--ink)]",
    label: "Good",
    dot: "bg-[#16A34A]",
    activeShadow: "4px 4px 0px #16A34A",
  },
};

const SIMPLE_TABS: readonly { id: "all" | SimpleGroup; label: string; dot?: string }[] = [
  { id: "all", label: "All" },
  { id: "remove", label: "Remove", dot: "bg-[var(--red)]" },
  { id: "change", label: "Change", dot: "bg-[#FFD600]" },
  { id: "good", label: "Good", dot: "bg-[#16A34A]" },
];

interface DiagnosticsRailProps {
  hasText: boolean;
  diagnostics: readonly PromptDiagnostic[];
  docChecks: readonly DocCheck[];
  filter: FilterCategory;
  activeId: string | null;
  audience?: AudienceLevel;
  onFilter: (f: FilterCategory) => void;
  onSelect: (diag: PromptDiagnostic) => void;
  onApply: (diag: PromptDiagnostic, sug: SuggestionOption) => void;
  onDismiss: (diag: PromptDiagnostic) => void;
  onAddSpellWord?: (word: string) => void;
  onInsertSnippet: (snippet: string, title: string) => void;
}

export function DiagnosticsRail({
  hasText,
  diagnostics,
  docChecks,
  filter,
  activeId,
  audience = "beginner",
  onFilter,
  onSelect,
  onApply,
  onDismiss,
  onAddSpellWord,
  onInsertSnippet,
}: DiagnosticsRailProps) {
  const [checksOpen, setChecksOpen] = useState(false);

  const counts: Record<"all" | SimpleGroup, number> = {
    all: diagnostics.length,
    remove: 0,
    change: 0,
    good: 0,
  };
  for (const d of diagnostics) counts[groupOf(d.category)] += 1;

  const shown = diagnostics.filter((d) => matchesFilter(d.category, filter));
  const passedChecks = docChecks.filter((c) => c.status === "pass").length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      {/* Sliding pill filter bar matching Red / Yellow / Green */}
      <div className="flex flex-wrap gap-1.5">
        {SIMPLE_TABS.map((t) => {
          const active = filter === t.id;
          return (
            <motion.button
              key={t.id}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => onFilter(t.id)}
              className={cn(
                "relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-[var(--ink)] px-3 py-1 text-[11px] font-bold transition-colors",
                active ? "text-white" : "bg-white text-[var(--ink)] hover:bg-[var(--paper-dim)]",
              )}
            >
              {active && (
                <motion.span
                  layoutId="diag-filter-pill"
                  transition={SLIDE_SPRING}
                  className="absolute inset-0 -z-0 rounded-full bg-[var(--ink)] shadow-[2px_2px_0px_#0D0D0D]"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {t.dot && (
                  <span className={cn("h-2 w-2 rounded-full border border-[var(--ink)]/50", t.dot)} />
                )}
                {t.label}
                <span className={cn("font-mono text-[10px] tabular-nums", active ? "opacity-90" : "opacity-60")}>
                  {counts[t.id]}
                </span>
              </span>
            </motion.button>
          );
        })}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-2 pb-2">
        {!hasText ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SLIDE_SPRING}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--ink)] bg-white p-8 text-center"
          >
            <CrayonCursorMark size={38} className="mb-2" />
            <p className="font-display text-sm font-black text-[var(--ink)]">
              Paste or type a prompt
            </p>
            <p className="mt-1.5 max-w-xs text-[11.5px] font-medium leading-relaxed text-[var(--ink-muted)]">
              Highlights appear instantly — <strong className="text-[var(--red)]">red</strong> to cut,{" "}
              <strong className="text-[#9A7400]">yellow</strong> to improve, and{" "}
              <strong className="text-[#15803D]">green</strong> for strong phrases to keep.
            </p>
          </motion.div>
        ) : shown.length === 0 ? (
          <motion.div
            key={`empty-${filter}`}
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={SLIDE_SPRING}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-[var(--ink)] bg-white p-7 text-center shadow-[3px_3px_0px_#0D0D0D]"
          >
            <span className="mb-2 grid h-8 w-8 place-items-center rounded-full border-2 border-[var(--ink)] bg-[#16A34A] text-white">
              <Check className="h-4 w-4 stroke-[3]" />
            </span>
            <p className="font-display text-sm font-black text-[var(--ink)]">
              {filter === "all"
                ? "Looks sharp!"
                : filter === "good"
                  ? "No strong terms highlighted yet"
                  : filter === "remove"
                    ? "Nothing to remove"
                    : "Nothing to change"}
            </p>
            <p className="mt-1 text-[11.5px] font-medium text-[var(--ink-muted)]">
              Expand the checklist below or run AI Rewrite for deeper ideas.
            </p>
          </motion.div>
        ) : (
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((d, idx) => {
              const meta = GROUP_META[groupOf(d.category)];
              const isActive = d.id === activeId;
              return (
                <motion.article
                  key={d.id}
                  layout
                  initial={{ opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 26, scale: 0.95 }}
                  whileHover={{ x: -1, y: -2 }}
                  whileTap={{ scale: 0.99 }}
                  transition={{ ...SLIDE_SPRING, delay: Math.min(idx * 0.025, 0.1) }}
                  onClick={() => onSelect(d)}
                  style={{
                    boxShadow: isActive ? meta.activeShadow : "2px 3px 0px #0D0D0D",
                  }}
                  className="flex shrink-0 cursor-pointer flex-col overflow-hidden rounded-2xl border-2 border-[var(--ink)] bg-white"
                >
                  {/* Editorial slip top header bar instead of AI-cliché left border stripe */}
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink)]/15 px-3 py-1.5",
                      meta.headerBg,
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full border-[1.5px] px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wide",
                          meta.badge,
                        )}
                      >
                        {d.category === "spelling" ? "Spelling" : meta.label}
                      </span>
                      <span className="font-mono text-[9.5px] font-bold text-[var(--ink-muted)]">
                        #{String(idx + 1).padStart(2, "0")}
                      </span>
                    </div>
                    {d.category !== "strength" && (
                      <motion.button
                        type="button"
                        whileHover={{ rotate: 90, scale: 1.1 }}
                        whileTap={{ scale: 0.85 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDismiss(d);
                        }}
                        className="cursor-pointer rounded-full p-0.5 text-[var(--ink-muted)] hover:bg-white hover:text-[var(--ink)]"
                        aria-label="Dismiss suggestion"
                      >
                        <X className="h-3.5 w-3.5 stroke-[2.5]" />
                      </motion.button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 p-3">
                    <div className="text-[12.5px] font-bold leading-snug text-[var(--ink)]">
                      <span className="rounded-md border border-[var(--ink)]/25 bg-[var(--paper)] px-1.5 py-0.5 font-mono text-[11px] font-bold">
                        {d.original}
                      </span>{" "}
                      <span className="text-[var(--ink-muted)]">→</span> {d.title}
                    </div>

                    <p className="text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                      {renderRichNodes(d.message)}
                    </p>

                    {audience === "beginner" && d.contrast && d.category !== "strength" && (
                      <div className="rounded-xl border border-[var(--ink)]/25 bg-[var(--paper)] px-2.5 py-1.5 text-[10.5px] leading-snug text-[var(--ink-soft)]">
                        <strong className="font-black text-[var(--ink)]">Why AI prefers this: </strong>
                        {renderRichNodes(d.contrast)}
                      </div>
                    )}

                    {audience === "beginner" && d.exampleBefore && d.exampleAfter && (
                      <div className="flex flex-col gap-1 rounded-xl border border-dashed border-[var(--ink)]/40 bg-[#F4F1EA]/70 px-2.5 py-1.5 font-mono text-[10px] leading-snug">
                        <div className="text-[var(--ink-muted)]">
                          <span className="font-black text-[var(--red)]">✗ </span>
                          {d.exampleBefore}
                        </div>
                        <div className="font-bold text-[var(--ink)]">
                          <span className="font-black text-[#16A34A]">✓ </span>
                          {d.exampleAfter}
                        </div>
                      </div>
                    )}

                    {(d.suggestions.length > 0 || (d.category === "spelling" && onAddSpellWord)) && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {d.suggestions.slice(0, 3).map((sug, i) =>
                          sug.kind === "hint" && !sug.action ? (
                            <div
                              key={i}
                              className="rounded-xl border border-dashed border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)]"
                            >
                              <strong className="text-[var(--ink)]">{sug.label}:</strong> {sug.detail}
                            </div>
                          ) : (
                            <motion.button
                              key={i}
                              type="button"
                              whileHover={{ x: -1, y: -1.5 }}
                              whileTap={{ x: 1, y: 1, scale: 0.95 }}
                              transition={{ type: "spring", stiffness: 520, damping: 28 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onApply(d, sug);
                              }}
                              className={cn(
                                "cursor-pointer rounded-full border-2 border-[var(--ink)] px-3 py-1 text-[10.5px] font-bold shadow-[2px_2px_0px_#0D0D0D] transition-colors",
                                sug.kind === "delete"
                                  ? "bg-[var(--red)] text-white hover:bg-[var(--ink)]"
                                  : "bg-[#FFD600] text-[#0D0D0D] hover:bg-[var(--ink)] hover:text-white",
                              )}
                            >
                              {formatActionLabel(sug.label, sug.kind)}
                            </motion.button>
                          ),
                        )}
                        {d.category === "spelling" && onAddSpellWord && (
                          <motion.button
                            type="button"
                            whileHover={{ x: -1, y: -1.5 }}
                            whileTap={{ x: 1, y: 1, scale: 0.95 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddSpellWord(d.original);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-white px-2.5 py-1 text-[10.5px] font-bold text-[var(--ink)] shadow-[2px_2px_0px_#0D0D0D] transition-colors hover:bg-[var(--ink)] hover:text-white"
                          >
                            <BookOpen className="h-3 w-3" />
                            Add to Dictionary
                          </motion.button>
                        )}
                      </div>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        )}

        {/* Collapsible checklist */}
        {hasText && docChecks.length > 0 && (
          <section className="shrink-0 overflow-hidden rounded-2xl border-2 border-[var(--ink)] bg-white shadow-[2px_3px_0px_#0D0D0D]">
            <motion.button
              type="button"
              whileTap={{ scale: 0.99 }}
              onClick={() => setChecksOpen((o) => !o)}
              className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--paper)]"
            >
              <span>
                Prompt Checklist{" "}
                <span className="ml-1 rounded-full bg-[var(--paper-dim)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-soft)]">
                  {passedChecks}/{docChecks.length}
                </span>
              </span>
              <ChevronDown
                className={cn("h-4 w-4 transition-transform duration-200", checksOpen && "rotate-180")}
              />
            </motion.button>

            <AnimatePresence initial={false}>
              {checksOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                  className="overflow-hidden border-t border-[var(--ink)]/15"
                >
                  <div className="flex flex-col gap-1.5 p-2.5">
                    {docChecks.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-start justify-between gap-2 rounded-xl bg-[var(--paper)] px-2.5 py-2"
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={cn(
                              "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-[var(--ink)]",
                              c.status === "pass"
                                ? "bg-[#16A34A] text-white"
                                : c.status === "warn"
                                  ? "bg-[#FFD600] text-[#0D0D0D]"
                                  : "bg-white text-[var(--ink)]",
                            )}
                          >
                            {c.status === "pass" ? (
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            ) : c.status === "warn" ? (
                              <AlertCircle className="h-2.5 w-2.5 stroke-[2.5]" />
                            ) : (
                              <Info className="h-2.5 w-2.5 stroke-[2.5]" />
                            )}
                          </span>
                          <div>
                            <div className="text-[11px] font-bold text-[var(--ink)]">{c.title}</div>
                            <div className="text-[10.5px] leading-snug text-[var(--ink-muted)]">{c.tip}</div>
                          </div>
                        </div>
                        {c.insertSnippet && c.status !== "pass" && (
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.94 }}
                            onClick={() => onInsertSnippet(c.insertSnippet!, c.title)}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full border border-[var(--ink)] bg-white px-2 py-0.5 text-[10px] font-bold text-[var(--ink)] hover:bg-[var(--ink)] hover:text-white"
                          >
                            <Plus className="h-3 w-3" />
                            Add
                          </motion.button>
                        )}
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        )}
      </div>
    </div>
  );
}
