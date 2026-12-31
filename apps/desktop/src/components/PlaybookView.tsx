import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, Trash2, X } from "lucide-react";
import { CrayonRule } from "@/components/CrayonMark";
import { Button } from "@/components/ui/button";
import { useProcabStore } from "@/store/useProcabStore";

const AVOID_TO_DO: readonly [string, string, string][] = [
  ["fast", "No metric or threshold", "under 200ms p95 latency / O(N) zero-copy scan"],
  ["robust", "Hides which faults matter", "timeouts + capped exponential backoff with jitter + typed errors"],
  ["scalable", "No load target axis", "stateless tier for 500 req/s / indexed for 1M rows"],
  ["handle", "Unclear reaction", "validate & reject (422), retry, sanitize, or log & fallback"],
  ["clean up", "Open-ended rewrite risk", "behavior-preserving refactor: guard clauses + zero dead code"],
  ["etc.", "Forces guesswork", "Closed enumerated list (or explicit extensibility contract)"],
  ["fix this", "Invites symptom patches", "diagnose root cause; Expected X / Actual Y; minimal diff + test"],
];

export function PlaybookView() {
  const { templates, saveTemplate, deleteTemplate, setPrompt, setActiveTab, notify } = useProcabStore();
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Custom");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleCreateTemplate(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    try {
      await saveTemplate({
        title: title.trim(),
        category: category.trim() || "Custom",
        description: description.trim(),
        body: body.trim(),
      });
      setTitle("");
      setCategory("Custom");
      setDescription("");
      setBody("");
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save template.");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
      {/* Reusable Prompt Blueprints / Templates */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-black uppercase tracking-tight text-[var(--ink)]">
              Prompt Blueprints
            </h2>
            <p className="text-xs font-medium text-[var(--ink-soft)]">
              1-click reusable templates available in both Studio and the floating Quick-Fix Card.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            className="rounded-full"
            onClick={() => setFormOpen((o) => !o)}
          >
            {formOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {formOpen ? "Cancel" : "New Template"}
          </Button>
        </div>

        {formOpen && (
          <form onSubmit={(e) => void handleCreateTemplate(e)} className="brutal-card-red flex flex-col gap-3 rounded-2xl p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="flex flex-col gap-1 font-mono text-[10px] font-black uppercase">
                Template Title *
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="PR Code Review"
                  className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-xs font-semibold outline-none focus:border-[var(--red)]"
                />
              </label>
              <label className="flex flex-col gap-1 font-mono text-[10px] font-black uppercase">
                Category *
                <input
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Review"
                  className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-xs font-semibold outline-none focus:border-[var(--red)]"
                />
              </label>
              <label className="flex flex-col gap-1 font-mono text-[10px] font-black uppercase md:col-span-2">
                Short Description
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="When to use this prompt blueprint"
                  className="h-9 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 font-sans text-xs font-semibold outline-none focus:border-[var(--red)]"
                />
              </label>
              <label className="flex flex-col gap-1 font-mono text-[10px] font-black uppercase md:col-span-2">
                Prompt Body *
                <textarea
                  required
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="### Task&#10;..."
                  className="border-2 border-[var(--ink)] bg-[var(--paper)] p-3 font-mono text-xs font-semibold outline-none focus:border-[var(--red)]"
                />
              </label>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--red)]">{error}</span>
              <Button type="submit" variant="primary" size="sm" className="rounded-full">
                Save Template
              </Button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <article key={tpl.id} className="brutal-card flex flex-col gap-2 rounded-2xl p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-full border border-[var(--ink)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[var(--ink)]">
                    {tpl.category}
                  </span>
                  <h3 className="mt-1 font-display text-sm font-black text-[var(--ink)]">{tpl.title}</h3>
                </div>
                {tpl.source === "user" && (
                  <button
                    type="button"
                    onClick={() => void deleteTemplate(tpl.id)}
                    className="cursor-pointer rounded-full border border-[var(--ink)] p-1 text-[var(--red)] hover:bg-[var(--red)] hover:text-white"
                    aria-label={`Delete ${tpl.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {tpl.description && (
                <p className="text-[11.5px] font-medium leading-snug text-[var(--ink-soft)]">{tpl.description}</p>
              )}
              <pre className="line-clamp-3 overflow-hidden rounded-xl border border-[var(--ink)]/25 bg-[var(--paper)] p-2 font-mono text-[10px] leading-relaxed text-[var(--ink-muted)]">
                {tpl.body}
              </pre>
              <div className="mt-auto pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full rounded-full"
                  onClick={() => {
                    setPrompt(tpl.body, { pushUndo: true, clearDismissed: true });
                    setActiveTab("editor");
                    notify(`Loaded "${tpl.title}"`);
                  }}
                >
                  Use in Editor
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="brutal-card-red p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-black uppercase tracking-tight text-[var(--ink)]">
            Optimal Prompt Formula
          </h2>
          <span className="border-2 border-[var(--ink)] bg-[var(--ink)] px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest text-white">
            Field Manual
          </span>
        </div>
        <CrayonRule color="#E61E14" className="my-2 max-w-xs" />
        <p className="text-xs font-medium text-[var(--ink-soft)]">
          Distilled from Anthropic, OpenAI, Google Gemini guides, <em>Lost in the Middle</em> (Liu et al., 2023),{" "}
          <em>Mind Your Tone</em> (2025), and software requirements ambiguity checklists.
        </p>
        <pre className="mt-3.5 overflow-x-auto border-[2.5px] border-[var(--ink)] bg-[var(--ink)] p-4 font-mono text-xs font-bold leading-relaxed text-white shadow-[4px_4px_0px_#E61E14]">
{`[IMPERATIVE VERB + EXACT ARTIFACT] + [CONTEXT / EXPECTED VS. ACTUAL]
+ [POSITIVE CONSTRAINTS & NON-GOALS] + [VERIFICATION CHECK] + [OUTPUT FORMAT]`}
        </pre>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="brutal-card flex flex-col gap-2.5 p-4">
          <h3 className="font-display text-sm font-black uppercase tracking-wide text-[var(--ink)]">
            1. Direct Imperative &gt; Polite Padding
          </h3>
          <div className="rounded-xl border-2 border-[var(--ink)] bg-[#E61E14]/[0.07] px-3 py-2 text-xs font-medium">
            <span className="mr-1.5 rounded-full border border-[var(--ink)] bg-[var(--red)] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-white">AVOID</span>
            &ldquo;Hey, could you please maybe try to clean up this code if possible?&rdquo;
          </div>
          <div className="rounded-xl border-2 border-[var(--ink)] bg-[#16A34A]/[0.09] px-3 py-2 text-xs font-semibold">
            <span className="mr-1.5 rounded-full border border-[var(--ink)] bg-[#16A34A] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-white">DO</span>
            &ldquo;Refactor <code className="border border-[var(--ink)] bg-white px-1 font-mono text-[11px]">parse()</code> using guard clauses to reduce cyclomatic complexity below 6.&rdquo;
          </div>
        </article>

        <article className="brutal-card flex flex-col gap-2.5 p-4">
          <h3 className="font-display text-sm font-black uppercase tracking-wide text-[var(--ink)]">
            2. Positive Targets &gt; Negative-Only Bans
          </h3>
          <div className="rounded-xl border-2 border-[var(--ink)] bg-[#E61E14]/[0.07] px-3 py-2 text-xs font-medium">
            <span className="mr-1.5 rounded-full border border-[var(--ink)] bg-[var(--red)] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-white">AVOID</span>
            &ldquo;Don&rsquo;t write unsafe SQL, don&rsquo;t use globals, and don&rsquo;t leave messy errors.&rdquo;
          </div>
          <div className="rounded-xl border-2 border-[var(--ink)] bg-[#16A34A]/[0.09] px-3 py-2 text-xs font-semibold">
            <span className="mr-1.5 rounded-full border border-[var(--ink)] bg-[#16A34A] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-white">DO</span>
            &ldquo;Use parameterized queries, keep state local in pure functions, and return typed errors.&rdquo;
          </div>
        </article>

        <article className="brutal-card flex flex-col gap-2.5 p-4">
          <h3 className="font-display text-sm font-black uppercase tracking-wide text-[var(--ink)]">
            3. Primacy / Recency Ordering
          </h3>
          <p className="text-xs font-medium leading-relaxed text-[var(--ink-soft)]">
            LLM recall forms a U-curve — strongest at the{" "}
            <strong className="bg-[var(--ink)] px-1 font-black text-white">START</strong> and{" "}
            <strong className="bg-[var(--ink)] px-1 font-black text-white">END</strong>, weakest in the middle. Wrap
            large logs or code in{" "}
            <code className="border border-[var(--ink)] bg-[var(--paper-dim)] px-1 font-mono text-[11px] font-bold text-[var(--red)]">
              &lt;context&gt;…&lt;/context&gt;
            </code>{" "}
            and anchor critical constraints right at the bottom.
          </p>
        </article>

        <article className="brutal-card flex flex-col gap-2.5 p-4">
          <h3 className="font-display text-sm font-black uppercase tracking-wide text-[var(--ink)]">
            4. Define &ldquo;Done&rdquo; Deterministically
          </h3>
          <div className="rounded-xl border-2 border-[var(--ink)] bg-[#E61E14]/[0.07] px-3 py-2 text-xs font-medium">
            <span className="mr-1.5 rounded-full border border-[var(--ink)] bg-[var(--red)] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-white">AVOID</span>
            &ldquo;Make sure everything works nicely when you finish.&rdquo;
          </div>
          <div className="rounded-xl border-2 border-[var(--ink)] bg-[#16A34A]/[0.09] px-3 py-2 text-xs font-semibold">
            <span className="mr-1.5 rounded-full border border-[var(--ink)] bg-[#16A34A] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-white">DO</span>
            &ldquo;Add boundary value tests (empty, min, max, invalid) and run{" "}
            <code className="border border-[var(--ink)] bg-white px-1 font-mono text-[11px]">vitest run</code>.&rdquo;
          </div>
        </article>
      </div>

      <article className="brutal-card p-5">
        <h3 className="font-display mb-3 text-sm font-black uppercase tracking-wide text-[var(--ink)]">
          5. Vague Words → Measurable Specs
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border-2 border-[var(--ink)] text-xs">
            <thead>
              <tr className="bg-[var(--ink)] text-left font-mono text-[10.5px] font-black uppercase tracking-wider text-white">
                <th className="border-r-2 border-white/25 px-3 py-2">Avoid</th>
                <th className="border-r-2 border-white/25 px-3 py-2">Why it fails</th>
                <th className="px-3 py-2">Replace with</th>
              </tr>
            </thead>
            <tbody>
              {AVOID_TO_DO.map(([avoid, why, better], idx) => (
                <tr
                  key={avoid}
                  className={idx % 2 === 0 ? "border-b-2 border-[var(--ink)] bg-white" : "border-b-2 border-[var(--ink)] bg-[var(--paper)]"}
                >
                  <td className="border-r-2 border-[var(--ink)] px-3 py-2.5 font-mono font-black text-[var(--red)]">
                    {avoid}
                  </td>
                  <td className="border-r-2 border-[var(--ink)] px-3 py-2.5 font-medium text-[var(--ink-soft)]">
                    {why}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold text-[var(--ink)]">{better}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}
