# Contributing to Procab

Thanks for helping make engineering prompts sharper, shorter, and higher-signal!

## High-Impact Ways to Contribute

1. **Add curated engineering vocabulary** in `packages/vocab/*.json`
   - Aim for **high-taste entries**: real vague phrases developers actually type → exact technical terms that unlock dramatically better LLM code.
   - Always include a sharp **`contrast`** note (*"X vs Y"*) so users learn *when* to choose one term over another.
2. **Improve deterministic lint rules** in `packages/engine/src/lintRules.ts`
   - Every rule must avoid false positives on comparative prose, code spans, URLs, and quantified metrics.
3. **Add macOS / Linux live focus adapters** alongside Windows UI Automation (`apps/desktop/electron/uia-watcher.ps1`).
4. **Report false positives / spelling edge cases** via GitHub Issues.

## Local Setup

```bash
git clone https://github.com/sanchit-K-panda/procab.git
cd procab
npm install
npm run build
npm start
```

## Vocabulary Entry Format

Every entry in `packages/vocab/*.json` is strictly validated by Zod (`VocabEntrySchema` in `packages/engine/src/types.ts`):

```json
{
  "id": "perf-debounce",
  "term": "debounce",
  "triggers": ["wait until user stops typing", "delay until typing stops"],
  "domains": ["performance", "ui_ux"],
  "context_keywords": ["input", "search", "typing", "keystroke", "api"],
  "definition": "Delay executing a callback until a quiet window elapses after the last event.",
  "contrast": "Use 'debounce' for bursty input (search box); use 'throttle' for steady cadence (scroll/resize).",
  "example_before": "wait until user stops typing before calling the search API",
  "example_after": "debounce the search API call by 300ms",
  "priority": 9
}
```

## Before Opening a Pull Request

Run the full verification suite:

```bash
npm run typecheck
npm test
npm run build
```

- Keep diffs minimal and focused.
- Keep `packages/engine/` pure (zero DOM / Electron / Node-fs coupling so it can stay reusable across desktop, CLI, and future adapters).
- Add targeted Vitest unit tests (happy path + boundary cases) for engine or overlay helper changes.
