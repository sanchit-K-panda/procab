import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { useProcabStore } from "@/store/useProcabStore";
import { Button } from "@/components/ui/button";
import { renderRichNodes } from "@/lib/utils";

export function DictionaryView() {
  const {
    entries,
    stats,
    customSpellWords,
    addUserEntry,
    deleteUserEntry,
    removeSpellWord,
    exportVocabularyJson,
    importVocabularyJson,
    notify,
  } = useProcabStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [visibleCount, setVisibleCount] = useState(60);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [term, setTerm] = useState("");
  const [domains, setDomains] = useState("");
  const [triggers, setTriggers] = useState("");
  const [definition, setDefinition] = useState("");
  const [contrast, setContrast] = useState("");
  const [keywords, setKeywords] = useState("");
  const [priority, setPriority] = useState("8");
  const [exBefore, setExBefore] = useState("");
  const [exAfter, setExAfter] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (domain && !e.domains.includes(domain)) return false;
      if (!q) return true;
      return (
        e.term.toLowerCase().includes(q) ||
        e.definition.toLowerCase().includes(q) ||
        e.contrast.toLowerCase().includes(q) ||
        e.triggers.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [entries, query, domain]);

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
    try {
      await addUserEntry({
        term: term.trim(),
        domains: split(domains).map((d) => d.toLowerCase()),
        triggers: split(triggers),
        definition: definition.trim(),
        contrast: contrast.trim(),
        context_keywords: split(keywords).map((k) => k.toLowerCase()),
        priority: Math.max(1, Math.min(10, Number(priority) || 8)),
        example_before: exBefore.trim(),
        example_after: exAfter.trim(),
      });
      setTerm("");
      setDomains("");
      setTriggers("");
      setDefinition("");
      setContrast("");
      setKeywords("");
      setExBefore("");
      setExAfter("");
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save entry.");
    }
  }

  function handleExport() {
    const json = exportVocabularyJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "procab-vocabulary.json";
    a.click();
    URL.revokeObjectURL(url);
    notify("Exported procab-vocabulary.json");
  }

  async function handleImport(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      await importVocabularyJson(text);
    } catch {
      notify("Import failed — invalid JSON pack");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => void handleImport(e)}
      />
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink)]" strokeWidth={2.5} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(60);
            }}
            placeholder="SEARCH TERMS, TRIGGERS, SYMBOLS (N+1, DEBOUNCE, MEMOIZE)…"
            className="h-10 w-full border-[2.5px] border-[var(--ink)] bg-[var(--paper-bright)] pl-9 pr-3 font-mono text-xs font-bold text-[var(--ink)] shadow-[3px_3px_0px_#0D0D0D] outline-none focus:border-[var(--red)]"
          />
        </div>

        <select
          value={domain}
          onChange={(e) => {
            setDomain(e.target.value);
            setVisibleCount(60);
          }}
          className="h-10 cursor-pointer border-[2.5px] border-[var(--ink)] bg-[var(--paper-bright)] px-3 font-mono text-xs font-bold uppercase text-[var(--ink)] shadow-[3px_3px_0px_#0D0D0D] outline-none focus:border-[var(--red)]"
        >
          <option value="">ALL DOMAINS ({entries.length})</option>
          {(stats?.domains ?? []).map((d) => (
            <option key={d.domain} value={d.domain}>
              {d.domain} ({d.count})
            </option>
          ))}
        </select>

        <Button variant="secondary" size="sm" className="h-10 rounded-none" onClick={handleExport}>
          <Download className="h-3.5 w-3.5" />
          Export
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="h-10 rounded-none"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" />
          Import
        </Button>
        <Button variant="primary" size="lg" className="h-10" onClick={() => setFormOpen((o) => !o)}>
          {formOpen ? <X className="h-4 w-4" strokeWidth={3} /> : <Plus className="h-4 w-4" strokeWidth={3} />}
          {formOpen ? "Cancel" : "Add Term"}
        </Button>
      </div>

      {customSpellWords.length > 0 && (
        <div className="brutal-card-sm flex flex-wrap items-center gap-1.5 bg-white px-3.5 py-2.5">
          <span className="mr-1 font-mono text-[10px] font-black uppercase tracking-wider text-[var(--ink-muted)]">
            Personal Spell Dictionary ({customSpellWords.length}):
          </span>
          {customSpellWords.map((w) => (
            <span
              key={w}
              className="inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--ink)]"
            >
              {w}
              <button
                type="button"
                onClick={() => void removeSpellWord(w)}
                className="cursor-pointer text-[var(--ink-muted)] hover:text-[var(--red)]"
                aria-label={`Remove ${w} from personal dictionary`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {formOpen && (
        <form onSubmit={(e) => void handleSubmit(e)} className="brutal-card-red p-4">
          <h3 className="mb-3 font-display text-sm font-black uppercase">Add Personal Entry</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase">
              Precise term *
              <input required value={term} onChange={(e) => setTerm(e.target.value)} placeholder="idempotency key" className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase">
              Domains *
              <input required value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="api_network, database" className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase md:col-span-2">
              Trigger phrases (comma-separated) *
              <input required value={triggers} onChange={(e) => setTriggers(e.target.value)} placeholder="unique retry token, avoid duplicate post" className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase md:col-span-2">
              Definition *
              <input required value={definition} onChange={(e) => setDefinition(e.target.value)} className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase md:col-span-2">
              Contrast (X vs Y)
              <input value={contrast} onChange={(e) => setContrast(e.target.value)} className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase">
              Context keywords
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="http, post, retry" className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase">
              Priority (1–10)
              <input type="number" min={1} max={10} value={priority} onChange={(e) => setPriority(e.target.value)} className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase">
              Before
              <input value={exBefore} onChange={(e) => setExBefore(e.target.value)} className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10.5px] font-black uppercase">
              After
              <input value={exAfter} onChange={(e) => setExAfter(e.target.value)} className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-sm font-semibold outline-none focus:border-[var(--red)]" />
            </label>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--red)]">{error}</span>
            <Button type="submit" variant="primary">Save Entry</Button>
          </div>
        </form>
      )}

      <div className="font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
        SHOWING {Math.min(visibleCount, filtered.length)} / {filtered.length} MATCHING ({entries.length} TOTAL)
      </div>

      <div className="grid grid-cols-1 gap-3.5 pb-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.slice(0, visibleCount).map((e) => (
          <article key={e.id} className="brutal-card flex flex-col gap-2 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-display text-[14px] font-black text-[var(--red)]">{e.term}</div>
                <div className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                  {e.domains.join(" · ")} · P{e.priority}
                  {e.source === "user" && (
                    <span className="ml-1.5 border border-[var(--ink)] bg-[var(--ink)] px-1 py-0.5 text-[9px] text-white">
                      CUSTOM
                    </span>
                  )}
                </div>
              </div>
              {e.source === "user" && (
                <button
                  type="button"
                  onClick={() => void deleteUserEntry(e.id)}
                  className="cursor-pointer border border-[var(--ink)] p-1 text-[var(--red)] hover:bg-[var(--red)] hover:text-white"
                  aria-label={`Delete ${e.term}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs font-medium leading-relaxed text-[var(--ink-soft)]">{renderRichNodes(e.definition)}</p>
            {e.contrast && (
              <div className="border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--ink-soft)]">
                <strong className="font-black text-[var(--red)]">VS: </strong>
                {renderRichNodes(e.contrast)}
              </div>
            )}
            <div className="mt-auto border-t border-dashed border-[var(--ink-muted)] pt-1.5 font-mono text-[10px] font-bold text-[var(--ink-muted)]">
              {e.triggers.slice(0, 4).join(" / ")}
            </div>
          </article>
        ))}
      </div>

      {filtered.length > visibleCount && (
        <div className="flex justify-center pb-6">
          <Button variant="ink" onClick={() => setVisibleCount((c) => c + 60)}>
            Load More ({filtered.length - visibleCount} left)
          </Button>
        </div>
      )}
    </div>
  );
}
