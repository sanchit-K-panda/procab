<p align="center">
  <img src="docs/assets/hero-banner.png" alt="Procab — Grammarly for AI Coding Prompts" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/sanchit-K-panda/procab/actions/workflows/ci.yml"><img src="https://github.com/sanchit-K-panda/procab/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0D0D0D?style=flat&labelColor=E61E14" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/engine-%3C%205ms%20offline-0D0D0D?style=flat&labelColor=FFD600" alt="Under 5ms Offline Engine" />
  <img src="https://img.shields.io/badge/vocab-291%20terms%20%7C%201%2C036%20triggers-0D0D0D?style=flat&labelColor=16A34A" alt="291 Terms" />
  <img src="https://img.shields.io/badge/privacy-100%25%20local%20%7C%200%20keylogging-0D0D0D?style=flat&labelColor=F4F1EA" alt="100% Local" />
</p>

<h3 align="center">
  Stop bloating prompts with LLM wrappers. Make them <em>shorter, sharper, and technically exact</em> — in real time, over every app.
</h3>

Most "prompt optimizers" call another LLM to turn a 2-line ask into a 40-line wall of boilerplate. **Procab** does the opposite: it runs a **deterministic `< 5 ms` engineering vocabulary, spelling, and prompt-craft brain** locally on your machine — floating over **Antigravity, Claude, ChatGPT, VS Code, Cursor, and Chrome** like Wispr Flow.

<p align="center">
  <img src="docs/assets/demo.webp" alt="Procab 21-second product walkthrough — live 39-word to 19-word AUTO-FIX rewrite, 1-click floating overlay, and 3-tier local brain" width="100%" />
</p>

---

## Why Procab? (3-Second Before → After)

| Before (Vague & Bloated — 39 words) | After (Procab 1-Click Fix — 19 words) |
|---|---|
| *"Hey, can you please maybe **wait until user stops typing before calling** the search API? It should be **fast** and **robust**. Also stop running a **query inside a loop**, and **remember the result** of the expensive pure calculation."* | *"__Debounce__ the search API (300ms). Target **< 200ms p95 latency** with **explicit error handling**. Eliminate the **N+1 query** and **memoize** the pure calculation."* |

**Every highlight teaches you *why*:** inline `"X vs Y"` contrast notes (`debounce` vs `throttle`, `cache` vs `memoize`, `idempotent` vs `retry-safe`, `paginate` vs `virtualize`) sharpen your engineering instincts every time you prompt.

---

## Non-Intrusive Floating Overlay (`Minimal Pill → 1-Click Inline Chip → Quick-Fix Card`)

Runs silently in your system tray and floats over every desktop & web prompt box with **zero browser extensions** and **zero OS keylogging**:

<p align="center">
  <img src="docs/assets/overlay-flow.png" alt="Procab floating overlay and Quick-Fix Card workflow" width="100%" />
</p>

1. **Minimal Auto-Anchored Logo Pill (`84×36`):** Fixed, distraction-free cursor pill that **automatically docks right above whichever prompt box you focus** (`ANTIGRAVITY`, `CLAUDE`, `CHATGPT`, `VS CODE`, `CURSOR`, `CHROME`) and **auto-hides** when focus leaves — never blocking your screen.
2. **1-Click Inline Fix Chip (Grammarly-Style):** Floats directly above the minimal pill (`REMOVE` red / `CHANGE` yellow / `CLARITY` blue) so you can patch your active app's text box in place with a single click — without ever opening the full card.
3. **Live Status Pill & Quick-Fix Card (`Ctrl+Shift+Space`):** Shares one unified transparent HWND with GPU-composited transitions (**zero Windows DWM resize lag**). Includes live streaming AI rewrites with 5 modes, Prompt Blueprints, 1-click `+Dict` personal spell words, and **`Replace In Box`** (refocuses your active app and replaces the text in ~100 ms while restoring your original clipboard).

---

## Full Procab Studio

### Live Editor, Context Strip & Beginner Mentor Rail
Traffic-light visual system on a crisp Neobrutalist Crayon canvas:
- **Red (`Remove`):** Polite padding, conversational lead-ins, and hedging (`"Hey, can you"`, `"please"`, `"maybe"`, `"ok so"`).
- **Yellow (`Change` + `Spelling` + `Vibe-Coder Doom Loops`):** Upgrades vague phrasing into exact dev terms, flags unquantified SRE buzzwords (`robust`, `fast`, `scalable`), catches common beginner doom-loop traps (symptomless `"it doesn't work"`, subjective UI asks, missing verification criteria, unbounded rewrites), and runs offline **Hunspell (`nspell`)** spellcheck (protecting `` `inline code` ``, fenced blocks, URLs, paths, camelCase, and tech terms).
- **Green (`Good`):** Rewards strong engineering phrases you already wrote (`guard clauses`, `pure helpers`, `strict types`, `idempotent`, `debounce`).
- **Context Strip & `LEARN: ON` Mode:** Pick your target `Stack` and `Agent` (or leave on `Auto`), and inspect plain-English **"Why AI prefers this"** + `✗ / ✓` Before→After explanations on every card.

<p align="center">
  <img src="docs/assets/studio-editor.png" alt="Procab Studio Editor with traffic-light highlights and diagnostics rail" width="100%" />
</p>

### Curated 291-Term Dictionary & Prompt Playbook
Search **291 curated engineering entries (1,036 triggers across 14 domains, including beginner Vibe-Coding → Engineering translations)** with `"VS:"` contrast boxes, import/export custom dictionaries as JSON, and use 6 built-in + custom **Prompt Blueprints** alongside the research-backed Prompt Playbook distilled from Anthropic, OpenAI, Google Gemini guides, and *Lost in the Middle* (Liu et al., 2023).

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/dictionary-view.png" alt="Procab 291-Term Engineering Vocabulary Dictionary" width="100%" />
      <p align="center"><sub><b>Dictionary</b> — Instant search, 14 domain filters, contrast notes, custom term editor &amp; JSON import/export</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/playbook-view.png" alt="Procab Optimal Prompt Formula Playbook" width="100%" />
      <p align="center"><sub><b>Playbook</b> — Research-backed prompting formula, Prompt Blueprints, AVOID/DO pairs &amp; measurable specs</sub></p>
    </td>
  </tr>
</table>

---

## How It Works (3-Tier Hybrid Brain)

```mermaid
flowchart LR
    A["Active Prompt Box<br/>(Antigravity, Claude, ChatGPT, VS Code, Cursor, Chrome)"] -->|"Windows UI Automation<br/>(Self-Healing · 0 Keylogging)"| F["Prompt-Only Smart Filter<br/>(Skips URLs, passwords, DOM dumps, muted apps)"]
    F --> T1["Tier 1 · Instant Offline Brain (&lt; 5 ms)<br/>291-Term Trie + Vibe-Coder Rules + Intent Extractor + Hunspell"]
    T1 --> UI["Anchored Pill / Inline Fix Chip / Quick-Fix Card + Studio<br/>Live Red / Yellow / Green Highlights &amp; 1-Click Fixes"]
    UI -->|"Click 'AI' (Optional)"| T2["Tier 2 · Local Ollama (Free, Private)<br/>Task-matched few-shot steering (qwen2.5-coder:1.5b / procab-coach)<br/>Auto-skips slow reasoning models + live streaming"]
    UI -.->|"Optional BYO Key (DPAPI-encrypted)"| T3["Tier 3 · OpenAI-Compatible API<br/>(1-click presets: OpenAI, Groq, OpenRouter, Gemini, DeepSeek, LM Studio)"]
    UI -->|"1-Click Inline Fix or 'Replace In Box' (~100 ms)"| A
```

| Layer | Engine | Latency | Cost / Privacy |
|---|---|---|---|
| **Tier 1 (Always On)** | Pure TypeScript (`packages/engine`) + `nspell` (`dictionary-en`) + 291-term trie + `extractPromptIntent()` | **`< 5 ms`** | **`$0` · 100% offline** |
| **Tier 2 (On Demand)** | Local **Ollama** (`procab-coach` or `qwen2.5-coder:1.5b`, task-matched few-shot steering, `temp: 0.1`) | **~3.6 s** warm on CPU | **`$0` · 100% offline** |
| **Tier 3 (Opt-In)** | BYO OpenAI-compatible API (`OpenAI`, `Groq`, `OpenRouter`, `Gemini`, `DeepSeek`, `LM Studio`) | **~0.5–1.5 s** | User key · DPAPI-encrypted locally |

---

## Quick Start

### Prerequisites
- **Node.js `20+`** (tested on Node `22` & `24`)
- **Windows 10 / 11** for the full live UI Automation overlay (`Replace In Box`, anchored pill, & 1-click inline fix chip). *The Studio UI, spell checker, clipboard workflow, and pure engine run cross-platform.*
- *(Optional)* **[Ollama](https://ollama.com/)** for free local Tier-2 AI rewrites.

### 1. Clone, Install & Build
```bash
git clone https://github.com/sanchit-K-panda/procab.git
cd procab
npm install
npm run build
```

### 2. Launch Procab
```bash
npm start
```
On Windows, you can also create **Desktop & Start Menu shortcuts** with the custom crayon cursor icon (zero terminal window flash):
```powershell
npm run shortcut
```
Or double-click `procab-v2.cmd` in the project root.

### 3. Optional: Enable Fast Local AI (Ollama + `procab-coach`)
Pull a lightweight `1.5B` coding model that runs fast even on CPU laptops:
```bash
ollama pull qwen2.5-coder:1.5b
ollama serve
```
- Procab automatically prefers fast non-reasoning coding models (skipping slow `<think>` models like `deepseek-r1` that time out on CPU), pre-warms them in RAM (`keep_alive: "30m"`), and uses **task-matched few-shot steering** (`bug` / `build` / `refine`) + locked decoding (`temperature: 0.1`) so small models output crisp technical prompts instead of literary essays.
- **1-Click `Build procab-coach`:** Open **Settings → Local Ollama** and click **Build `procab-coach`** to bake Procab's specialized system prompt & decoding parameters directly into a custom local Ollama model. *(Want to fine-tune your own LoRA? See [`training/README.md`](training/README.md).)*
- **Prefer cloud speed?** Switch **Settings → Deep Rewrite Provider** to **BYO OpenAI-Compatible API** and pick a 1-click preset (`OpenAI`, `Groq`, `OpenRouter`, `Gemini`, `DeepSeek`, `LM Studio`).

### 4. Browser Dev Preview (No Electron Needed)
```bash
npm run dev
```
- Studio: `http://127.0.0.1:5173/`
- Overlay preview: `http://127.0.0.1:5173/?mode=overlay` *(add `&stage=minimal`, `&stage=pill`, or `&stage=card`)*

---

## Shortcuts & Controls

| Action | Shortcut / Trigger |
|---|---|
| Summon / collapse floating Quick-Fix Card from any app | **`Ctrl + Shift + Space`** *(customizable in Settings)* |
| Open Command Palette inside Studio | **`Ctrl + K`** |
| Collapse Quick-Fix Card back to Minimal Pill | **`Esc`** |
| Patch top issue without opening the full card | Click **`CUT` / `FIX`** on the floating Inline Fix Chip |
| Inspect `"Why AI prefers this"`, `"X vs Y"` contrast & fixes | **Hover** any underlined span |
| Apply AI rewrite & paste directly into active prompt box | **`Apply & Replace`** |
| Toggle live watch / clipboard watch / auto-start / quit | Right-click **System Tray** icon |

---

## Privacy & Safety Rules

- **Zero keylogging:** Uses a self-healing Windows UI Automation watcher (`AutomationElement.FocusedElement`) strictly on focused editable controls — never hooks keyboard input.
- **Passwords, read-only fields & muted apps skipped:** Controls with `IsPassword = true`, read-only boxes, URL bars, JSON/JWT blobs, full-page DOM roots, and user-muted apps are rejected automatically.
- **100% local & encrypted storage:** Custom vocabulary, prompt history, and settings live in `%APPDATA%\procab-v2\procab.db` (`sql.js` WASM SQLite with automatic corrupt-DB backup & recovery). Optional BYO API keys are encrypted at rest via Windows **DPAPI (`safeStorage`)**. Zero telemetry or analytics.

See [SECURITY.md](SECURITY.md) for full details.

---

## Project Architecture

```text
procab/
├── packages/
│   ├── vocab/                    # 14 curated domain JSON files (291 entries, 1,036 triggers, incl. vibe_coding.json)
│   └── engine/                   # Pure, zero-DOM strict TypeScript brain + Vitest suite
│       ├── src/analyzer.ts       # Token trie, domain ranker, 4-axis scorer, MD/XML structurer
│       ├── src/intent.ts         # Deterministic task/stack/goal/constraint intent extractor
│       ├── src/lintRules.ts      # Filler, SRE ambiguity, Vibe-Coder doom-loop & structure rules
│       ├── src/templates.ts      # 6 built-in + custom Prompt Blueprints
│       ├── src/spell.ts          # Offline Hunspell (nspell) + Damerau-Levenshtein ranker
│       ├── src/techWords.ts      # Curated programming & AI-tooling allowlist
│       ├── src/mask.ts           # Fenced code, inline backtick & URL span masker
│       ├── src/promptFilter.ts   # Prompt-only classifier + screen-dump filter
│       └── src/ollama.ts         # Streaming Ollama + BYO client, few-shot steering & procab-coach builder
├── apps/desktop/
│   ├── electron/                 # Electron 36 main, preload IPC, sql.js DB, DPAPI secrets,
│   │                             # self-healing UIA supervisor, windowBounds & uia-watcher.ps1
│   ├── scripts/                  # esbuild bundler, dev runner & Windows shortcut creator
│   └── src/                      # React 19 + CodeMirror 6 + Tailwind v4 + Framer Motion UI
├── training/                     # Optional ChatML dataset generator, Unsloth LoRA script & Modelfile.procab
└── docs/assets/                  # README hero banner, animated WebP demo & live screenshots
```

## Tech Stack

- **Engine (`@procab/engine`):** Strict TypeScript (`strict`, `noUncheckedIndexedAccess`), Zod, `nspell` + `dictionary-en` (lazy-loaded Hunspell), Vitest
- **Desktop Shell:** Electron 36, esbuild, `sql.js` (pure-WASM SQLite — zero native MSVC compile needed), Windows DPAPI (`safeStorage`), Windows UI Automation (`uia-watcher.ps1`)
- **UI:** React 19, Vite 6, Tailwind CSS v4, CodeMirror 6 (`@codemirror/lint`, `@codemirror/merge`, `@codemirror/lang-markdown`), Framer Motion, Radix UI, `cmdk`, Zustand, Lucide icons

---

## Development & Verification

```bash
npm run typecheck   # Strict TS across engine, tests, renderer & Electron main
npm test            # 71 Vitest unit & regression tests across 8 test files
npm run build       # Production Vite bundle + Electron main/preload + assets
```

---

## Roadmap

- [ ] **Offline English grammar linting** via [`Automattic/harper`](https://github.com/Automattic/harper) (`harper.js` WASM) alongside `nspell`
- [ ] **macOS Accessibility & Linux AT-SPI** focus adapters for cross-platform live orb sync
- [ ] **One-click installer** (`electron-builder` `.exe` / `.dmg` releases)
- [ ] **Standalone CLI + MCP `stdio` server** sharing `@procab/engine` directly

---

## Contributing

Love a sharp engineering term that makes AI models write 10× better code?
- **Suggest a term in 30 seconds:** open a [**Vocabulary Term Issue**](https://github.com/sanchit-K-panda/procab/issues/new?template=vocab_term.md)
- **Submit a PR:** read [CONTRIBUTING.md](CONTRIBUTING.md)

## License

Released under the [MIT License](LICENSE). If Procab sharpened your prompts, consider giving the repo a ⭐!
