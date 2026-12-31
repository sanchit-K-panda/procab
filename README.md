<p align="center">
  <img src="docs/assets/hero-banner.png" alt="Procab — Grammarly for AI Coding Prompts" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/sanchit-K-panda/procab/actions/workflows/ci.yml"><img src="https://github.com/sanchit-K-panda/procab/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0D0D0D?style=flat&labelColor=E61E14" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/engine-%3C%205ms%20offline-0D0D0D?style=flat&labelColor=FFD600" alt="Under 5ms Offline Engine" />
  <img src="https://img.shields.io/badge/vocab-277%20terms%20%7C%20975%20triggers-0D0D0D?style=flat&labelColor=16A34A" alt="277 Terms" />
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

## Wispr-Style Floating Overlay (`Orb → Pill → Quick-Fix Card`)

Runs silently in your system tray and floats over every desktop & web prompt box with **zero browser extensions** and **zero OS keylogging**:

<p align="center">
  <img src="docs/assets/overlay-flow.png" alt="Procab 3-stage floating overlay: Orb to Pill to Quick-Fix Card" width="100%" />
</p>

1. **Floating Orb (`62×62`):** Always-on-top, click-through transparent HWND with a live fix-count badge and subtle concentric ink-ripple pulse when you type. Drag the rim anywhere.
2. **Live Status Pill:** Shares the exact same HWND bounds as the orb (`orb ↔ pill` morphs with **zero Windows DWM resize lag**). Shows your active surface (`ANTIGRAVITY`, `CLAUDE`, `CHATGPT`, `CHROME`, `CODE`), live **Red / Yellow / Green** counts, prompt score, and a 1-click jump to Studio.
3. **Quick-Fix Card (`Ctrl+Shift+Space`):** Pre-mounted CodeMirror 6 editor with traffic-light highlights, 1-click **`CUT` / `FIX` / `SPELL` / `AI` / `AUTO-FIX`**, and **`Replace In Box`** (refocuses your active app and replaces the text in ~100 ms while restoring your original clipboard).

---

## Full Procab Studio

### Live Editor & Paper-Slip Diagnostics Rail
Traffic-light visual system on a crisp Neobrutalist Crayon canvas:
- **Red (`Remove`):** Polite padding, conversational lead-ins, and hedging (`"Hey, can you"`, `"please"`, `"maybe"`, `"ok so"`).
- **Yellow (`Change` + `Spelling`):** Vague phrases → sharp engineering terms, unquantified SRE buzzwords (`robust`, `fast`, `scalable`), run-on structure warnings, and offline **Hunspell (`nspell`)** typo detection (protects `` `inline code` ``, fenced blocks, URLs, paths, camelCase, and tech terms).
- **Green (`Good`):** Rewards strong engineering phrases you already wrote (`guard clauses`, `pure helpers`, `strict types`, `idempotent`, `debounce`).

<p align="center">
  <img src="docs/assets/studio-editor.png" alt="Procab Studio Editor with traffic-light highlights and diagnostics rail" width="100%" />
</p>

### Curated 277-Term Dictionary & Prompt Playbook
Search 277 curated engineering entries (975 triggers across 12 domains) with `"VS:"` contrast boxes, add your own custom terms live, and reference the research-backed Prompt Playbook distilled from Anthropic, OpenAI, Google Gemini guides, and *Lost in the Middle* (Liu et al., 2023).

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/dictionary-view.png" alt="Procab 277-Term Engineering Vocabulary Dictionary" width="100%" />
      <p align="center"><sub><b>Dictionary</b> — Instant search, domain filter, contrast notes, and custom term editor</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/playbook-view.png" alt="Procab Optimal Prompt Formula Playbook" width="100%" />
      <p align="center"><sub><b>Playbook</b> — Research-backed prompting formula, AVOID/DO pairs &amp; measurable specs</sub></p>
    </td>
  </tr>
</table>

---

## How It Works (3-Tier Hybrid Brain)

```mermaid
flowchart LR
    A["Active Prompt Box<br/>(Antigravity, Claude, ChatGPT, VS Code, Chrome)"] -->|"Windows UI Automation<br/>(Opt-in · 0 Keylogging)"| F["Prompt-Only Smart Filter<br/>(Skips URLs, passwords, DOM dumps)"]
    F --> T1["Tier 1 · Instant Offline Brain (&lt; 5 ms)<br/>Token Trie (277 terms) + Lint Rules + Hunspell Spelling"]
    T1 --> UI["Floating Orb / Pill / Card + Studio<br/>Live Red / Yellow / Green Highlights &amp; 1-Click Fixes"]
    UI -->|"Click 'AI' (Optional)"| T2["Tier 2 · Local Ollama (Free, Private)<br/>Auto-selects fast 1–4B model (e.g. qwen2.5-coder:1.5b)<br/>Pre-warmed in RAM + streaming watchdog"]
    UI -.->|"Optional BYO Key"| T3["Tier 3 · OpenAI-Compatible API<br/>(Groq, Gemini Flash, OpenAI, etc.)"]
    UI -->|"Click 'Replace In Box' (~100 ms)"| A
```

| Layer | Engine | Latency | Cost / Privacy |
|---|---|---|---|
| **Tier 1 (Always On)** | Pure TypeScript (`packages/engine`) + `nspell` (`dictionary-en`) + 277-term trie | **`< 5 ms`** | **\$0 · 100% offline** |
| **Tier 2 (On Demand)** | Local **Ollama** (`qwen2.5-coder:1.5b` auto-preferred & pre-warmed) | **~3–7 s** on CPU | **\$0 · 100% offline** |
| **Tier 3 (Opt-In)** | BYO OpenAI-compatible API in Settings | **~0.5–1.5 s** | User key · local only |

---

## Quick Start

### Prerequisites
- **Node.js `20+`** (tested on Node `22` & `24`)
- **Windows 10 / 11** for the full live UI Automation overlay (`Replace In Box` & focused text-box watching). *The Studio UI, spell checker, clipboard workflow, and pure engine run cross-platform.*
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

### 3. Optional: Enable Fast Local AI (Ollama)
Pull a lightweight `1.5B` model that runs fast even on CPU laptops:
```bash
ollama pull qwen2.5-coder:1.5b
ollama serve
```
Procab automatically detects `qwen2.5-coder:1.5b`, pre-warms it into RAM on launch (`keep_alive: "30m"`), and streams rewrites cleanly without timeouts. Prefer cloud speed? Switch **Settings → Deep Rewrite Provider** to **BYO OpenAI-Compatible API**.

### 4. Browser Dev Preview (No Electron Needed)
```bash
npm run dev
```
- Studio: `http://127.0.0.1:5173/`
- Overlay preview: `http://127.0.0.1:5173/?mode=overlay` *(add `&stage=orb`, `&stage=pill`, or `&stage=card`)*

---

## Shortcuts & Controls

| Action | Shortcut / Trigger |
|---|---|
| Summon / collapse floating Quick-Fix Card from any app | **`Ctrl + Shift + Space`** |
| Open Command Palette inside Studio | **`Ctrl + K`** |
| Collapse Quick-Fix Card back to Orb | **`Esc`** |
| Inspect word explanation, `"X vs Y"` contrast & fixes | **Hover** any underlined span |
| Apply AI rewrite & paste directly into active prompt box | **`Apply & Replace`** |
| Toggle live watch / clipboard watch / quit | Right-click **System Tray** icon |

---

## Privacy & Safety Rules

- **Zero keylogging:** Uses Windows UI Automation (`AutomationElement.FocusedElement`) strictly on focused editable controls — never hooks keyboard input.
- **Passwords & read-only fields skipped:** Controls with `IsPassword = true`, read-only boxes, URL bars, JSON/JWT blobs, and full-page DOM roots are rejected automatically.
- **100% local storage:** Custom vocabulary, prompt history, and settings live in `%APPDATA%\procab-v2\procab.db` (`sql.js` WASM SQLite). Zero telemetry or analytics.

See [SECURITY.md](SECURITY.md) for full details.

---

## Project Architecture

```text
procab/
├── packages/
│   ├── vocab/                  # 13 curated domain JSON files (277 entries, 975 triggers)
│   └── engine/                 # Pure, zero-DOM strict TypeScript brain + Vitest suite
│       ├── src/analyzer.ts     # Token trie, domain ranker, 4-axis scorer, MD/XML structurer
│       ├── src/lintRules.ts    # Filler, SRE ambiguity, negative-framing & run-on rules
│       ├── src/spell.ts        # Offline Hunspell (nspell) + Damerau-Levenshtein ranker
│       ├── src/techWords.ts    # Curated programming & AI-tooling allowlist
│       ├── src/mask.ts         # Fenced code, inline backtick & URL span masker
│       ├── src/promptFilter.ts # Prompt-only classifier + screen-dump filter
│       └── src/ollama.ts       # Streaming Ollama client, model auto-picker & warm-up
├── apps/desktop/
│   ├── electron/               # Electron 36 main, preload IPC, sql.js DB, uia-watcher.ps1
│   ├── scripts/                # esbuild bundler, dev runner & Windows shortcut creator
│   └── src/                    # React 19 + CodeMirror 6 + Tailwind v4 + Framer Motion UI
└── docs/assets/                # README hero banner & live screenshots
```

## Tech Stack

- **Engine (`@procab/engine`):** Strict TypeScript (`strict`, `noUncheckedIndexedAccess`), Zod, `nspell` + `dictionary-en` (lazy-loaded Hunspell), Vitest
- **Desktop Shell:** Electron 36, esbuild, `sql.js` (pure-WASM SQLite — zero native MSVC compile needed), Windows UI Automation (`uia-watcher.ps1`)
- **UI:** React 19, Vite 6, Tailwind CSS v4, CodeMirror 6 (`@codemirror/lint`, `@codemirror/merge`, `@codemirror/lang-markdown`), Framer Motion, Radix UI, `cmdk`, Zustand, Lucide icons

---

## Development & Verification

```bash
npm run typecheck   # Strict TS across engine, tests, renderer & Electron main
npm test            # 47 Vitest unit & regression tests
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
