import { z } from "zod";
import { slugify } from "./stem";

export const PromptTemplateSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(2).max(80),
  category: z.string().min(2).max(32),
  description: z.string().max(180).default(""),
  body: z.string().min(5).max(8000),
  source: z.enum(["seed", "user"]).default("user"),
});

export type PromptTemplate = z.infer<typeof PromptTemplateSchema>;

export const NewPromptTemplateInputSchema = PromptTemplateSchema.omit({
  id: true,
  source: true,
}).extend({
  id: z.string().min(1).max(80).optional(),
});

export type NewPromptTemplateInput = z.infer<typeof NewPromptTemplateInputSchema>;

export function makeTemplateId(input: NewPromptTemplateInput): string {
  const raw = input.id?.trim().toLowerCase() || `tpl-${slugify(input.title)}`;
  return raw.slice(0, 80);
}

export const SEED_TEMPLATES: readonly PromptTemplate[] = [
  {
    id: "seed-bug-fix",
    title: "Root-Cause Bug Fix",
    category: "Debug",
    description: "Pinpoint expected vs actual behavior, require a regression test, and cap blast radius.",
    body: [
      "### Task",
      "Diagnose and fix the root cause of <bug symptom> in `<file-or-symbol>`.",
      "",
      "### Reproduction",
      "- **Expected:** <exact expected behavior>",
      "- **Actual:** <current failure / error / stack trace>",
      "",
      "### Constraints",
      "- Preserve public API signatures and unrelated behavior.",
      "- Add a regression test that fails before the fix and passes after.",
      "",
      "### Verification",
      "- Run the relevant test suite and typecheck with zero errors.",
    ].join("\n"),
    source: "seed",
  },
  {
    id: "seed-safe-refactor",
    title: "Behavior-Preserving Refactor",
    category: "Refactor",
    description: "Simplify complex functions with guard clauses, pure helpers, and strict types.",
    body: [
      "### Task",
      "Refactor `<file-or-module>` into small pure helpers with early-return guard clauses and strict TypeScript types.",
      "",
      "### Constraints",
      "- Keep external inputs, outputs, and side effects identical (behavior-preserving).",
      "- Remove dead code and duplicated branches; avoid adding new runtime dependencies.",
      "",
      "### Verification",
      "- All existing unit tests pass unchanged; typecheck passes with zero warnings.",
    ].join("\n"),
    source: "seed",
  },
  {
    id: "seed-api-endpoint",
    title: "Production API Endpoint",
    category: "Backend",
    description: "Contract-first endpoint spec with schema validation, idempotency, and typed errors.",
    body: [
      "### Task",
      "Implement `POST /api/<resource>` with strict schema validation and idempotency.",
      "",
      "### Requirements",
      "- Validate request body/params at the boundary; return `422` with structured field errors on invalid input.",
      "- Use parameterized SQL queries and explicit transaction boundaries.",
      "- Enforce `<rate-limit / auth policy>` and redact secrets/PII from logs.",
      "",
      "### Verification",
      "- Add integration tests covering happy path, validation failure, unauthorized access, and duplicate replay.",
    ].join("\n"),
    source: "seed",
  },
  {
    id: "seed-boundary-tests",
    title: "Boundary & Edge-Case Tests",
    category: "Testing",
    description: "Generate deterministic tests for empty, min/max, malformed, and race conditions.",
    body: [
      "### Task",
      "Write deterministic unit tests for `<function-or-module>` covering boundary values and failure modes.",
      "",
      "### Cases to Cover",
      "- Empty / null / zero / max-length inputs",
      "- Malformed input and error propagation",
      "- Concurrent or repeated calls (idempotency / ordering)",
      "",
      "### Constraints",
      "- Mock network/clock dependencies so tests run offline in <500 ms with zero flakiness.",
    ].join("\n"),
    source: "seed",
  },
  {
    id: "seed-security-audit",
    title: "Security & Perf Audit",
    category: "Review",
    description: "Structured audit for injection, auth bypass, N+1 queries, and memory leaks.",
    body: [
      "### Task",
      "Audit `<target files / PR diff>` for security vulnerabilities and performance bottlenecks.",
      "",
      "### Checklist",
      "- AuthN/AuthZ gaps, path traversal, injection (SQL/XSS/command), secret exposure",
      "- N+1 queries, unbounded loops/buffers, missing timeouts, event listener leaks",
      "",
      "### Output Format",
      "- Group findings by Severity (`Critical` / `High` / `Medium`), citing exact file:line and a minimal patch for each.",
    ].join("\n"),
    source: "seed",
  },
  {
    id: "seed-arch-review",
    title: "Architecture Trade-off Spec",
    category: "Design",
    description: "Compare 2-3 concrete options with latency, complexity, and failure-mode trade-offs.",
    body: [
      "### Task",
      "Design the architecture for <feature/system> targeting <expected load / latency SLA>.",
      "",
      "### Output Format",
      "- Compare 2-3 concrete approaches in a table (complexity, latency, operational risk, migration cost).",
      "- Recommend one approach with explicit non-goals, data schema, and failure recovery strategy.",
    ].join("\n"),
    source: "seed",
  },
];
