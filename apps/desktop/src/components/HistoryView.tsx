import { ArrowUpRight, Clock, Trash2 } from "lucide-react";
import { useProcabStore } from "@/store/useProcabStore";
import { Button } from "@/components/ui/button";
import { CrayonCursorMark } from "@/components/CrayonMark";
import { formatRelativeTime } from "@/lib/utils";

export function HistoryView() {
  const { history, stats, setPrompt, setActiveTab, clearHistory, notify } = useProcabStore();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
      <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-display text-xl font-black uppercase tracking-tight text-[var(--ink)]">
            Prompt History
          </h2>
          <p className="mt-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            {history.length} snapshot{history.length === 1 ? "" : "s"}
            {stats?.avgScore ? ` · AVG ${stats.avgScore}/100` : ""}
          </p>
        </div>
        {history.length > 0 && (
          <Button variant="danger" size="sm" onClick={() => void clearHistory()}>
            <Trash2 className="h-3.5 w-3.5" />
            Clear history
          </Button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center border-[2.5px] border-dashed border-[var(--ink)] bg-[var(--paper-bright)] p-12 text-center shadow-[4px_4px_0px_#0D0D0D]">
          <CrayonCursorMark size={40} className="mb-2" />
          <p className="font-display flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-[var(--ink)]">
            <Clock className="h-4 w-4 text-[var(--red)]" />
            No saved snapshots yet
          </p>
          <p className="mt-1.5 max-w-md text-xs font-medium text-[var(--ink-muted)]">
            Snapshots are stamped automatically when you run an AI rewrite or press the bookmark icon in the editor.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {history.map((h) => {
            const strong = h.scoreOverall >= 72;
            return (
              <article
                key={h.id}
                className="brutal-card brutal-press flex flex-col gap-2.5 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="border-2 border-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-black tabular-nums text-white"
                      style={{
                        background: strong ? "#0D0D0D" : "#E61E14",
                        boxShadow: strong ? "2px 2px 0px #E61E14" : "2px 2px 0px #0D0D0D",
                      }}
                    >
                      {h.scoreOverall}
                    </span>
                    <span className="border-2 border-[var(--ink)] bg-[var(--paper-dim)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[var(--ink)]">
                      {h.taskLabel}
                    </span>
                    <span className="font-mono text-[10.5px] font-bold uppercase text-[var(--ink-muted)]">
                      {formatRelativeTime(h.createdAt)}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setPrompt(h.rewritten || h.prompt, { pushUndo: true, clearDismissed: true });
                      setActiveTab("editor");
                      notify("Loaded snapshot into editor");
                    }}
                  >
                    Open
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <p className="line-clamp-2 text-xs font-medium text-[var(--ink-soft)]">{h.prompt}</p>
                {h.rewritten && h.rewritten !== h.prompt && (
                  <div className="overflow-hidden rounded-xl border-2 border-[var(--ink)] bg-[var(--paper)]">
                    <div className="border-b border-[var(--ink)]/15 bg-[#16A34A]/15 px-2.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-[#14532D]">
                      Rewritten
                    </div>
                    <p className="line-clamp-2 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[var(--ink)]">
                      {h.rewritten}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
