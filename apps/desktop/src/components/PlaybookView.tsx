import { CrayonRule } from "@/components/CrayonMark";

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
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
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
