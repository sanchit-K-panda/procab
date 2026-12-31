import { useEffect, useRef } from "react";
import { EditorState, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  drawSelection,
  EditorView,
  hoverTooltip,
  keymap,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { findMaskedRanges, structurePrompt, type PromptDiagnostic, type SuggestionOption } from "@procab/engine";
import { CODE_LANGUAGES } from "@/lib/codeLanguages";

interface SyncPayload {
  readonly diagnostics: readonly PromptDiagnostic[];
  readonly activeId: string | null;
}

const setProcabState = StateEffect.define<SyncPayload>();

const procabField = StateField.define<SyncPayload>({
  create: () => ({ diagnostics: [], activeId: null }),
  update(value, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setProcabState)) return eff.value;
    }
    return value;
  },
});

const procabDecorations = EditorView.decorations.compute([procabField], (state) => {
  const { diagnostics, activeId } = state.field(procabField);
  const docText = state.doc.toString();
  const docLen = state.doc.length;
  const rawDecorations: { from: number; to: number; dec: Decoration }[] = [];

  for (const r of findMaskedRanges(docText)) {
    if (r.start >= 0 && r.end <= docLen && r.start < r.end) {
      rawDecorations.push({
        from: r.start,
        to: r.end,
        dec: Decoration.mark({ class: "pc-code-masked" }),
      });
    }
  }

  for (const d of diagnostics) {
    if (d.start < 0 || d.end > docLen || d.start >= d.end) continue;
    const activeCls = d.id === activeId ? " pc-mark-active" : "";
    rawDecorations.push({
      from: d.start,
      to: d.end,
      dec: Decoration.mark({
        class: `pc-mark pc-mark-${d.category}${activeCls}`,
        attributes: { "data-diag-id": d.id },
      }),
    });
  }

  rawDecorations.sort((a, b) => a.from - b.from || a.to - b.to);
  const builder = new RangeSetBuilder<Decoration>();
  for (const item of rawDecorations) {
    builder.add(item.from, item.to, item.dec);
  }
  return builder.finish();
});

export function applyDiagnosticEdit(
  currentText: string,
  diag: PromptDiagnostic,
  sug: SuggestionOption,
): string | null {
  if (sug.action === "structure_md") {
    return structurePrompt(currentText, "markdown");
  }
  if (sug.action === "structure_xml") {
    return structurePrompt(currentText, "xml");
  }
  if (sug.kind === "hint") return null;
  if (currentText.slice(diag.start, diag.end) !== diag.original) return null;

  const before = currentText.slice(0, diag.start);
  let after = currentText.slice(diag.end);
  if (sug.capitalizeNext && after.length > 0 && /^[a-z]/.test(after[0] ?? "")) {
    after = (after[0] ?? "").toUpperCase() + after.slice(1);
  }

  let next = before + sug.replacement + after;
  if (sug.kind === "delete") {
    next = next.replace(/([^\S\r\n]){2,}/g, " ");
    next = next.replace(/ +([.,!?;:])/g, "$1");
    if (before.length === 0) next = next.replace(/^[ \t]+/, "");
  }
  return next;
}

const CAT_COLORS: Readonly<Record<string, { bg: string; fg: string }>> = {
  vocab: { bg: "#FFD600", fg: "#0D0D0D" },
  ambiguous: { bg: "#FFD600", fg: "#0D0D0D" },
  spelling: { bg: "#FFD600", fg: "#0D0D0D" },
  filler: { bg: "#E61E14", fg: "#FFFFFF" },
  structure: { bg: "#FFD600", fg: "#0D0D0D" },
  strength: { bg: "#16A34A", fg: "#FFFFFF" },
};

export interface PromptEditorProps {
  value: string;
  diagnostics: readonly PromptDiagnostic[];
  activeId: string | null;
  onChange: (next: string) => void;
  onSelectDiag: (id: string | null) => void;
  onApplySuggestion: (diag: PromptDiagnostic, sug: SuggestionOption) => void;
  onDismiss: (diag: PromptDiagnostic) => void;
  onAddSpellWord?: (word: string) => void;
  focusSpan?: { start: number; end: number; nonce: number } | null;
  autoFocusToken?: number;
  placeholderText?: string;
}

const DEFAULT_PLACEHOLDER =
  "Write or paste your coding prompt here… Hover any underlined phrase for instant fixes, or press Ctrl+K for commands.";

export function PromptEditor({
  value,
  diagnostics,
  activeId,
  onChange,
  onSelectDiag,
  onApplySuggestion,
  onDismiss,
  onAddSpellWord,
  focusSpan,
  autoFocusToken,
  placeholderText = DEFAULT_PLACEHOLDER,
}: PromptEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const callbacksRef = useRef({ onChange, onSelectDiag, onApplySuggestion, onDismiss, onAddSpellWord });
  callbacksRef.current = { onChange, onSelectDiag, onApplySuggestion, onDismiss, onAddSpellWord };

  useEffect(() => {
    if (!hostRef.current) return;

    const tooltipExt = hoverTooltip(
      (view, pos) => {
        const { diagnostics: diags } = view.state.field(procabField);
        const hit = diags.find((d) => pos >= d.start && pos <= d.end);
        if (!hit) return null;

        return {
          pos: hit.start,
          end: hit.end,
          above: true,
          create() {
            const dom = document.createElement("div");
            dom.style.cssText = "max-width:340px;padding:12px 13px;font-family:var(--font-ui);background:#FFFFFF;color:#0D0D0D;";

            const head = document.createElement("div");
            head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;";
            const cStyle = CAT_COLORS[hit.category] ?? { bg: "#0D0D0D", fg: "#FFFFFF" };
            const badge = document.createElement("span");
            badge.textContent =
              hit.category === "strength"
                ? "GOOD · KEEP"
                : hit.category === "filler"
                  ? "REMOVE"
                  : hit.category === "spelling"
                    ? "SPELLING"
                    : "CHANGE";
            badge.style.cssText = `font-size:9px;font-weight:900;letter-spacing:0.1em;padding:2px 6px;border:1.5px solid #0D0D0D;background:${cStyle.bg};color:${cStyle.fg};`;
            head.appendChild(badge);

            if (hit.category !== "strength") {
              const headActions = document.createElement("div");
              headActions.style.cssText = "display:flex;align-items:center;gap:4px;";
              if (hit.category === "spelling" && callbacksRef.current.onAddSpellWord) {
                const addBtn = document.createElement("button");
                addBtn.type = "button";
                addBtn.textContent = "+ DICT";
                addBtn.style.cssText =
                  "border:1.5px solid #0D0D0D;background:#FFFFFF;color:#0D0D0D;font-size:9.5px;font-weight:900;cursor:pointer;padding:1px 6px;";
                addBtn.addEventListener("mousedown", (e) => {
                  e.preventDefault();
                  callbacksRef.current.onAddSpellWord?.(hit.original);
                });
                headActions.appendChild(addBtn);
              }
              const dismissBtn = document.createElement("button");
              dismissBtn.type = "button";
              dismissBtn.textContent = "DISMISS";
              dismissBtn.style.cssText =
                "border:1.5px solid #0D0D0D;background:#F4F1EA;color:#0D0D0D;font-size:9.5px;font-weight:900;cursor:pointer;padding:1px 6px;";
              dismissBtn.addEventListener("mousedown", (e) => {
                e.preventDefault();
                callbacksRef.current.onDismiss(hit);
              });
              headActions.appendChild(dismissBtn);
              head.appendChild(headActions);
            }
            dom.appendChild(head);

            const title = document.createElement("div");
            title.textContent = hit.title;
            title.style.cssText = "font-size:12.5px;font-weight:800;color:#0D0D0D;margin-bottom:4px;";
            dom.appendChild(title);

            const desc = document.createElement("div");
            desc.textContent = hit.message.replace(/`/g, "");
            desc.style.cssText = "font-size:11.5px;line-height:1.45;color:#2E2C28;margin-bottom:7px;";
            dom.appendChild(desc);

            if (hit.contrast) {
              const ctr = document.createElement("div");
              ctr.textContent = "VS: " + hit.contrast.replace(/`/g, "");
              ctr.style.cssText =
                "font-size:11px;line-height:1.4;color:#2E2C28;background:#F4F1EA;border:2px solid #0D0D0D;padding:5px 8px;margin-bottom:8px;font-weight:600;";
              dom.appendChild(ctr);
            }

            if (hit.suggestions.length > 0) {
              const actions = document.createElement("div");
              actions.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;";
              for (const sug of hit.suggestions.slice(0, 3)) {
                if (sug.kind === "hint") {
                  const hintEl = document.createElement("div");
                  hintEl.textContent = `${sug.label}: ${sug.detail}`;
                  hintEl.style.cssText =
                    "font-size:11px;color:#2E2C28;border:2px dashed #0D0D0D;background:#F4F1EA;padding:4px 8px;font-weight:600;";
                  actions.appendChild(hintEl);
                } else {
                  const btn = document.createElement("button");
                  btn.type = "button";
                  btn.textContent = sug.kind === "delete" ? `✕ ${sug.label}` : `→ ${sug.label}`;
                  const baseBg = sug.kind === "delete" ? "#FFFFFF" : "#0D0D0D";
                  const baseFg = sug.kind === "delete" ? "#E61E14" : "#FFFFFF";
                  btn.style.cssText =
                    `border:2px solid #0D0D0D;background:${baseBg};color:${baseFg};font-size:11px;font-weight:900;text-transform:uppercase;padding:4px 9px;cursor:pointer;box-shadow:2px 2px 0px #0D0D0D;`;
                  btn.addEventListener("mouseenter", () => {
                    btn.style.background = "#E61E14";
                    btn.style.color = "#FFFFFF";
                  });
                  btn.addEventListener("mouseleave", () => {
                    btn.style.background = baseBg;
                    btn.style.color = baseFg;
                  });
                  btn.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    callbacksRef.current.onApplySuggestion(hit, sug);
                  });
                  actions.appendChild(btn);
                }
              }
              dom.appendChild(actions);
            }

            return { dom };
          },
        };
      },
      { hoverTime: 180 },
    );

    const state = EditorState.create({
      doc: value,
      extensions: [
        history(),
        drawSelection(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, codeLanguages: CODE_LANGUAGES }),
        procabField,
        procabDecorations,
        tooltipExt,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChange(update.state.doc.toString());
          }
          if (update.selectionSet) {
            const pos = update.state.selection.main.head;
            const { diagnostics: diags } = update.state.field(procabField);
            const hit = diags.find((d) => pos >= d.start && pos <= d.end);
            callbacksRef.current.onSelectDiag(hit ? hit.id : null);
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount once; value sync handled cleanly below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (samples, undo, AI accept, card replace).
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Sync inline semantic decorations whenever diagnostics or activeId change.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setProcabState.of({ diagnostics, activeId }),
    });
  }, [diagnostics, activeId]);

  // Scroll & select span when user clicks a card in the side rail.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !focusSpan) return;
    const len = view.state.doc.length;
    const from = Math.max(0, Math.min(len, focusSpan.start));
    const to = Math.max(from, Math.min(len, focusSpan.end));
    view.dispatch({
      selection: { anchor: from, head: to },
      scrollIntoView: true,
    });
    view.focus();
  }, [focusSpan]);

  // Auto-focus editor when the Quick-Fix Card opens so the user can type immediately.
  useEffect(() => {
    if (!autoFocusToken) return;
    const view = viewRef.current;
    if (!view) return;
    view.requestMeasure();
    view.focus();
  }, [autoFocusToken]);

  return (
    <div
      className="app-no-drag relative h-full w-full cursor-text overflow-hidden"
      onMouseDown={(e) => {
        const view = viewRef.current;
        if (view && e.target === e.currentTarget) {
          view.focus();
        }
      }}
    >
      {!value && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[18px] right-[20px] left-[27px] z-[1] select-none font-medium italic text-[var(--ink-muted)]"
          style={{ fontSize: "16px", lineHeight: 1.78, fontFamily: "var(--font-ui)" }}
        >
          {placeholderText}
        </div>
      )}
      <div
        ref={hostRef}
        onMouseDown={(e) => {
          const view = viewRef.current;
          if (view && e.target === hostRef.current) {
            view.focus();
          }
        }}
        className="h-full w-full"
      />
    </div>
  );
}
