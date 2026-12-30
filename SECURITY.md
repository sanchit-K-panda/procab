# Security & Privacy Policy

Procab is designed to be **local-first, private, and transparent**.

## Privacy Guarantees

- **Zero telemetry or analytics:** Procab makes no outbound network requests unless you explicitly configure a local Ollama URL or opt-in BYO OpenAI-compatible API endpoint in Settings.
- **Zero OS keylogging:** The optional Live Text-Box Watch (`apps/desktop/electron/uia-watcher.ps1`) uses Windows UI Automation (`AutomationElement.FocusedElement`) to read the text of focused editable controls only. It never installs keyboard hooks (`SetWindowsHookEx`) and never logs keystrokes.
- **Password & read-only protection:** Password controls (`IsPassword = true`), read-only fields, full-screen page DOMs, and Procab's own process ID are strictly ignored.
- **Local storage only:** Custom vocabulary, prompt history, and settings are stored locally in `%APPDATA%\procab-v2\procab.db`. If you enter a BYO API key, it stays on your local machine and is never logged or transmitted anywhere except the API base URL you configured.

## Reporting a Vulnerability

Please **do not** open a public issue for security vulnerabilities.

Instead, report it privately using **GitHub Security Advisories** (**Security → Advisories → Report a vulnerability** on this repository) with reproduction steps and impact details.
