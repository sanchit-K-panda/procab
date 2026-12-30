import { useEffect, useRef } from "react";
import { MergeView } from "@codemirror/merge";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { AlertCircle, Check, Copy, Loader2, X } from "lucide-react";
import type { AiRewriteResult } from "@procab/engine";
import { Button } from "@/components/ui/button";
import { CrayonCursorMark } from "@/components/CrayonMark";

interface AiDiffPanelProps {
  original: string;
  result: AiRewriteResult | null;
  loading: boolean;
  error: string | null;
  modelName: string;
  onAccept: () => void;
  onCopy: (text: string) => void;
  onRetry: () => void;
  onClose: () => void;
}

export function AiDiffPanel({
  original,
  result,
  loading,
  error,
  modelName,
  onAccept,
  onCopy,
  onRetry,
  onClose,
}: AiDiffPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current || !result) return;
    containerRef.current.innerHTML = "";
    const mergeView = new MergeView({
      parent: containerRef.current,
      a: {
        doc: original,
        extensions: [
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.lineWrapping,
          markdown(),
        ],
      },
      b: {
        doc: result.rewritten,
        extensions: [
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.lineWrapping,
          markdown(),
        ],
      },
      highlightChanges: true,
      gutter: true,
    });
    return () => mergeView.destroy();
  }, [original, result]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onClick={onClose}
    >
      <div
        className="brutal-card-red flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden bg-[var(--paper)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-[2.5px] border-[var(--ink)] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <CrayonCursorMark size={30} className="shrink-0" />
            <div>
              <h2 className="font-display text-sm font-black uppercase tracking-tight text-[var(--ink)]">
                AI Contextual Rewrite Diff
              </h2>
              <p className="font-mono text-[10.5px] font-bold uppercase text-[var(--ink-muted)]">
                {result
                  ? `${result.provider} · ${result.model} · ${result.elapsedMs} MS`
                  : `Running via ${modelName}`}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close diff">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {loading && (
            <div className="brutal-card flex h-60 flex-col items-center justify-center gap-3 bg-white text-[var(--ink)]">
              <Loader2 className="h-7 w-7 animate-spin text-[var(--red)]" />
              <div className="font-display text-sm font-black uppercase tracking-wide">
                Rewriting with {modelName}…
              </div>
              <div className="font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
                Grounded with Procab findings (100% local Ollama).
              </div>
            </div>
          )}

          {!loading && error && (
            <div className="brutal-card-red flex flex-col items-center justify-center gap-3 bg-white p-8 text-center">
              <AlertCircle className="h-8 w-8 text-[var(--red)]" />
              <p className="max-w-lg text-sm font-bold text-[var(--ink)]">{error}</p>
              <p className="max-w-lg text-xs font-medium text-[var(--ink-muted)]">
                Make sure Ollama is running (
                <code className="border border-[var(--ink)] bg-[var(--paper-dim)] px-1 font-mono text-[11px]">
                  ollama serve
                </code>
                ) or switch provider in Settings.
              </p>
              <div className="flex gap-2 pt-1">
                <Button variant="primary" onClick={onRetry}>
                  Retry
                </Button>
                <Button variant="secondary" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          )}

          {!loading && result && (
            <div className="flex flex-col gap-4">
              {result.summary && (
                <div className="brutal-card-sm bg-white px-3.5 py-2.5 text-xs font-semibold text-[var(--ink-soft)]">
                  <span className="mr-1.5 bg-[var(--ink)] px-1.5 py-0.5 font-mono text-[9.5px] font-black uppercase text-white">
                    SUMMARY
                  </span>
                  {result.summary}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 font-mono text-[10.5px] font-black uppercase tracking-widest">
                <div className="border-2 border-[var(--ink)] bg-[var(--paper-dim)] px-3 py-1 text-[var(--ink)]">
                  BEFORE
                </div>
                <div className="border-2 border-[var(--ink)] bg-[var(--red)] px-3 py-1 text-white">
                  AFTER
                </div>
              </div>
              <div
                ref={containerRef}
                className="min-h-[220px] max-h-[340px] overflow-auto border-[2.5px] border-[var(--ink)] bg-white shadow-[4px_4px_0px_#0D0D0D]"
              />

              {result.changes.length > 0 && (
                <div className="brutal-card bg-white p-3.5">
                  <div className="mb-2 font-mono text-[10.5px] font-black uppercase tracking-widest text-[var(--ink)]">
                    Key Edits ({result.changes.length})
                  </div>
                  <div className="flex flex-col gap-2">
                    {result.changes.map((c, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 items-start gap-2 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 py-2 text-xs md:grid-cols-[1fr_auto_1fr_1.4fr]"
                      >
                        <span className="font-mono font-bold text-[var(--red)] line-through">{c.before}</span>
                        <span className="hidden font-black text-[var(--ink)] md:inline">→</span>
                        <span className="font-mono font-black text-[var(--ink)]">{c.after}</span>
                        <span className="font-medium text-[var(--ink-soft)]">{c.why}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {!loading && result && (
          <div className="flex items-center justify-between border-t-[2.5px] border-[var(--ink)] bg-white px-5 py-3">
            <Button variant="ghost" onClick={onClose}>
              Discard
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => onCopy(result.rewritten)}>
                <Copy className="h-3.5 w-3.5" />
                Copy rewrite
              </Button>
              <Button variant="primary" onClick={onAccept}>
                <Check className="h-3.5 w-3.5" />
                Apply rewrite
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
