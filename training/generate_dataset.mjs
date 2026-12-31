/**
 * Deterministic synthetic dataset generator for fine-tuning a small local LLM
 * (e.g. Qwen2.5-Coder-1.5B-Instruct via Unsloth QLoRA -> GGUF -> Ollama)
 * into a dedicated developer coding-prompt architect (`procab-coach`).
 *
 * Usage: node training/generate_dataset.mjs
 * Output: training/procab_dataset.jsonl (ChatML `messages` format)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const vocabDir = path.join(repoRoot, "packages", "vocab");
const outPath = path.join(__dirname, "procab_dataset.jsonl");

const SYSTEM_PROMPT = [
  "You are Procab, a senior software architect who upgrades rough developer and vibe-coder prompts into precise instructions for AI coding agents.",
  "Output ONLY the upgraded coding prompt — never do literary synonym paraphrasing, never answer the prompt, preserve code/paths verbatim, and apply exact software engineering terms, scope locks, and verification steps.",
].join(" ");

const CURATED_VIBE_PAIRS = [
  {
    raw: "hey fix the login button its broken when i click it nothing happens",
    upgraded:
      "Diagnose and fix the login submit handler in `<login-component>`. Expected: submitting valid credentials navigates to `/dashboard` and invalid credentials display an inline error. Actual: clicking triggers no action. Identify the root cause before editing, keep unrelated files unchanged, and add a unit test covering both states.",
  },
  {
    raw: "build me a full saas dashboard with auth stripe billing admin panel and analytics",
    upgraded:
      "Plan-first gate: before writing code, slice this into vertical milestones (1. Auth, 2. Billing webhook, 3. Dashboard metrics, 4. RBAC admin) and propose the exact files and schema for Milestone 1 only. Wait for approval before editing.",
  },
  {
    raw: "the table with 10000 users lags like crazy when scrolling make it fast",
    upgraded:
      "Optimize `<users-table>` for 10,000+ rows using a virtualized list (windowed rendering) and memoized row cells targeting 60 FPS scroll (<16ms frame time). Preserve existing column sorting/filtering and verify with a render benchmark.",
  },
  {
    raw: "stop users from clicking the pay button twice and getting charged twice",
    upgraded:
      "Enforce an idempotent checkout submit in `<checkout-form>` and `<charge-endpoint>`: disable the button with a loading state while in flight, attach a client-generated `Idempotency-Key` header, and deduplicate retries server-side inside a database transaction. Add a duplicate-submission test.",
  },
  {
    raw: "ok so make the search bar not hit the api on every single letter typed",
    upgraded:
      "Debounce search input queries in `<search-bar>` by 250ms and cancel stale in-flight requests with `AbortController` to prevent out-of-order response overwrites. Add a unit test verifying rapid keystrokes emit only one final fetch.",
  },
  {
    raw: "clean up this huge messy file without breaking anything and make sure it works",
    upgraded:
      "Perform a behavior-preserving refactor of `<target-file>`: extract pure helper functions, replace deep nesting with early-return guard clauses, enforce strict TypeScript types, and remove dead code. Keep public exports unchanged and run `npm test` + `npm run typecheck` to verify zero regressions.",
  },
  {
    raw: "make sure only admins can delete posts and hide api keys safely",
    upgraded:
      "Enforce a server-side RBAC authorization guard on `DELETE /api/posts/:id` returning `403 Forbidden` for non-admin sessions, and load third-party API keys strictly from server-side environment variables with secret redaction in logs. Add integration tests for unauthenticated (401) and non-admin (403) callers.",
  },
  {
    raw: "my ui freezes whenever it parses a big json file please fix it",
    upgraded:
      "Move large JSON parsing out of `<target-component>` into a non-blocking Web Worker with explicit malformed-JSON error handling and a skeleton/progress indicator so UI interactions stay at 60 FPS. Verify with a 20MB test fixture.",
  },
  {
    raw: "make the settings page look better and show something while loading",
    upgraded:
      "Refine `<settings-page>` visual hierarchy, 8px spacing rhythm, and WCAG AA contrast using existing design tokens (do not change the palette). Render a layout-matched skeleton loader while fetching config plus explicit empty and error-retry states.",
  },
  {
    raw: "my database query inside a loop is super slow fix it",
    upgraded:
      "Eliminate the N+1 query inside `<target-service>` by replacing the per-item lookup loop with a single batched SQL `JOIN` or `WHERE id = ANY($1)` query. Measure before/after query count and latency, targeting <100ms p95.",
  },
  {
    raw: "save the user draft automatically while typing and keep them logged in after refresh",
    upgraded:
      "Implement debounced optimistic persistence (400ms debounce, `AbortController`, visible save/retry badge) for `<draft-editor>`, and persist authentication across reloads via HttpOnly refresh-token cookies with rotation instead of `localStorage`.",
  },
  {
    raw: "write tests for the parser and edge cases etc",
    upgraded:
      "Add deterministic unit tests for `<parser-module>` using boundary value analysis: empty input, whitespace-only, max-length payload, malformed syntax, Unicode characters, and nested delimiters. Run the test suite and confirm <500ms execution.",
  },
];

const FILLER_PREFIXES = [
  "",
  "hey can you please ",
  "ok so ",
  "could you maybe ",
  "please help me ",
];

const rows = [];
const seenRaw = new Set();

function pushRow(raw, upgraded) {
  const key = raw.trim().toLowerCase();
  if (!key || !upgraded.trim() || seenRaw.has(key)) return;
  seenRaw.add(key);
  rows.push({
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `<raw_prompt>\n${raw.trim()}\n</raw_prompt>` },
      { role: "assistant", content: upgraded.trim() },
    ],
  });
}

for (const pair of CURATED_VIBE_PAIRS) {
  pushRow(pair.raw, pair.upgraded);
}

const jsonFiles = fs.readdirSync(vocabDir).filter((f) => f.endsWith(".json")).sort();
let idx = 0;
for (const file of jsonFiles) {
  const entries = JSON.parse(fs.readFileSync(path.join(vocabDir, file), "utf8"));
  for (const e of entries) {
    if (!e.example_before || !e.example_after) continue;
    const prefix = FILLER_PREFIXES[idx % FILLER_PREFIXES.length];
    idx += 1;
    const raw = `${prefix}${e.example_before}`;
    const capAfter = e.example_after.charAt(0).toUpperCase() + e.example_after.slice(1);
    const upgraded = /[.!?]$/.test(capAfter)
      ? `${capAfter} Keep changes scoped cleanly and verify with targeted tests.`
      : `${capAfter}. Keep changes scoped cleanly and verify with targeted tests.`;
    pushRow(raw, upgraded);
  }
}

fs.writeFileSync(outPath, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
console.log(`Generated ${rows.length} training pairs -> ${outPath}`);
