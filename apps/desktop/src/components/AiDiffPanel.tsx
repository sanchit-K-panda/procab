import { useEffect, useRef } from "react";
import { MergeView } from "@codemirror/merge";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { AlertCircle, Check, Copy, Loader2, Settings, Square, X } from "lucide-react";
import type { AiRewriteResult } from "@procab/engine";
import { Button } from "@/components/ui/button";
import { CrayonCursorMark } from "@/components/CrayonMark";

interface AiDiffPanelProps {
  original: string;
  result: AiRewriteResult | null;
  loading: boolean;
  streamText: string;
  error: string | null;
  modelName: string;
  onAccept: () => void;
  onCopy: (text: string) => void;
  onRetry: () => void;
  onCancel: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function AiDiffPanel({
  original,
  result,
  loading,
  streamText,
  error,
  modelName,
  onAccept,
  onCopy,
  onRetry,
  onCancel,
  onOpenSettings,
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
        className="brutal-card-red flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-[var(--paper)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-[2.5px] border-[var(--ink)] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <CrayonCursorMark size={30} className="shrink-0" />
            <div>
              <h2 className="font-display text-sm font-black uppercase tracking-tight text-[var(--ink)]">
                AI Prompt Architect Diff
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
            <div className="brutal-card flex min-h-60 flex-col justify-between gap-4 rounded-2xl bg-white p-6 text-[var(--ink)]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--red)]" />
                  <div>
                    <div className="font-display text-sm font-black uppercase tracking-wide">
                      Upgrading coding prompt with {modelName}…
                    </div>
                    <div className="font-mono text-[10.5px] font-bold uppercase text-[var(--ink-muted)]">
                      Grounded with Procab intent brief &amp; technical vocabulary.
                    </div>
                  </div>
                </div>
                <Button variant="danger" size="sm" className="rounded-full" onClick={onCancel}>
                  <Square className="h-2.5 w-2.5 fill-current" />
                  Stop
                </Button>
              </div>

              {streamText && (
                <div className="rounded-2xl border-2 border-[var(--ink)] bg-[var(--paper)] p-4">
                  <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] px-2.5 py-0.5 font-mono text-[9.5px] font-black uppercase text-white">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                    Live Stream
                  </div>
                  <p className="whitespace-pre-wrap font-mono text-xs font-semibold leading-relaxed text-[var(--ink)]">
                    {streamText}
                  </p>
                </div>
              )}
            </div>
          )}

          {!loading && error && (
            <div className="brutal-card-red flex flex-col items-center justify-center gap-3 rounded-2xl bg-white p-8 text-center">
              <AlertCircle className="h-8 w-8 text-[var(--red)]" />
              <p className="max-w-lg text-sm font-bold text-[var(--ink)]">{error}</p>
              <p className="max-w-lg text-xs font-medium text-[var(--ink-muted)]">
                For fast local CPU rewrites, select{" "}
                <code className="border border-[var(--ink)] bg-[var(--paper-dim)] px-1 font-mono text-[11px]">
                  qwen2.5-coder:1.5b
                </code>{" "}
                (or build{" "}
                <code className="border border-[var(--ink)] bg-[var(--paper-dim)] px-1 font-mono text-[11px]">
                  procab-coach
                </code>
                ), or connect a cloud API in Settings.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button variant="primary" className="rounded-full" onClick={onRetry}>
                  Retry
                </Button>
                <Button
                  variant="secondary"
                  className="rounded-full"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                >
                  <Settings className="h-3.5 w-3.5" />
                  Switch Model / Settings
                </Button>
                <Button variant="ghost" className="rounded-full" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          )}

          {!loading && result && (
            <div className="flex flex-col gap-4">
              {result.warnings && result.warnings.length > 0 ? (
                <div className="flex flex-col gap-1.5 rounded-2xl border-2 border-[var(--ink)] bg-[#FFD600]/25 px-4 py-3 text-xs font-semibold text-[var(--ink)] shadow-[3px_3px_0px_#0D0D0D]">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-[var(--red)]" />
                    <span className="rounded-full border border-[var(--ink)] bg-[#FFD600] px-2 py-0.5 font-mono text-[9.5px] font-black uppercase text-[#0D0D0D]">
                      REVIEW BEFORE APPLYING
                    </span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-5 text-[11.5px] text-[var(--ink-soft)]">
                    {result.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                result.summary && (
                  <div className="brutal-card-sm rounded-2xl bg-white px-4 py-2.5 text-xs font-semibold text-[var(--ink-soft)]">
                    <span className="mr-2 rounded-full bg-[#16A34A] px-2 py-0.5 font-mono text-[9.5px] font-black uppercase text-white">
                      WHY IT&apos;S BETTER
                    </span>
                    {result.summary}
                  </div>
                )
              )}

              <div className="grid grid-cols-2 gap-3 font-mono text-[10.5px] font-black uppercase tracking-widest">
                <div className="rounded-xl border-2 border-[var(--ink)] bg-[var(--paper-dim)] px-3 py-1 text-[var(--ink)]">
                  BEFORE (YOUR DRAFT)
                </div>
                <div className="rounded-xl border-2 border-[var(--ink)] bg-[#16A34A] px-3 py-1 text-white">
                  AFTER (ENGINEERED PROMPT)
                </div>
              </div>
              <div
                ref={containerRef}
                className="max-h-[340px] overflow-auto rounded-2xl border-[2.5px] border-[var(--ink)] bg-white shadow-[4px_4px_0px_#0D0D0D]"
              />

              {result.changes.length > 0 && (
                <div className="brutal-card rounded-2xl bg-white p-3.5">
                  <div className="mb-2 font-mono text-[10.5px] font-black uppercase tracking-widest text-[var(--ink)]">
                    What Changed &amp; Why AI Writes Better Code ({result.changes.length})
                  </div>
                  <div className="flex flex-col gap-2">
                    {result.changes.map((c, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 items-start gap-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--paper)] px-3 py-2 text-xs md:grid-cols-[0.9fr_auto_1fr_1.5fr]"
                      >
                        <span className="font-mono font-bold text-[var(--red)] line-through">{c.before}</span>
                        <span className="hidden font-black text-[var(--ink)] md:inline">→</span>
                        <span className="font-mono font-black text-[#15803D]">{c.after}</span>
                        <span className="font-medium leading-snug text-[var(--ink-soft)]">{c.why}</span>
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
            <Button variant="ghost" className="rounded-full" onClick={onClose}>
              Discard
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" className="rounded-full" onClick={() => onCopy(result.rewritten)}>
                <Copy className="h-3.5 w-3.5" />
                Copy rewrite
              </Button>
              <Button variant="primary" className="rounded-full" onClick={onAccept}>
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
