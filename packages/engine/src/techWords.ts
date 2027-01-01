/**
 * Programming / AI-tooling words that general English (Hunspell en_US) does not know.
 * Stored lowercase; matching is case-insensitive and suffix-tolerant (see spell.ts).
 */
export const TECH_WORDS: readonly string[] = [
  // Brands, tools, runtimes
  "procab", "antigravity", "claude", "chatgpt", "openai", "gemini", "ollama", "qwen", "deepseek", "llama", "anthropic",
  "electron", "react", "vite", "vitest", "tailwind", "zustand", "codemirror", "framer", "radix", "shadcn", "lucide",
  "typescript", "javascript", "nodejs", "npm", "pnpm", "yarn", "deno", "bun", "webpack", "esbuild", "rollup", "eslint",
  "prettier", "babel", "tsc", "tsx", "jsx", "json", "yaml", "toml", "xml", "html", "css", "scss", "sql", "sqlite",
  "postgres", "postgresql", "mysql", "redis", "mongodb", "graphql", "grpc", "protobuf", "docker", "kubernetes", "k8s",
  "github", "gitlab", "git", "vscode", "powershell", "bash", "wsl", "linux", "macos", "windows", "wasm", "webassembly",
  "nspell", "hunspell", "harper", "pytest", "unittest", "jest", "playwright", "puppeteer", "cypress", "wispr",
  "neobrutalist", "crayon", "figma", "stripe", "supabase", "firebase", "vercel", "cloudflare", "nginx", "kafka",
  // Dev vocabulary
  "api", "apis", "sdk", "cli", "gui", "ui", "ux", "ide", "ci", "cd", "orm", "jwt", "oauth", "cors", "csrf", "xss",
  "ssrf", "sse", "tls", "ssl", "http", "https", "tcp", "udp", "dns", "cdn", "rpc", "ipc", "uia", "hwnd", "dom", "svg",
  "ascii", "utf", "uuid", "regex", "regexp", "repo", "repos", "config", "configs", "env", "dev", "devs", "devops",
  "localhost", "backend", "frontend", "fullstack", "middleware", "namespace", "namespaces", "boolean", "booleans",
  "enum", "enums", "struct", "structs", "tuple", "tuples", "async", "await", "callback", "callbacks", "closure",
  "closures", "runtime", "runtimes", "refactor", "refactors", "refactored", "refactoring", "linter", "linters",
  "linting", "lint", "typecheck", "typechecking", "codebase", "codebases", "monorepo", "monorepos", "changelog",
  "readme", "dotfile", "dotfiles", "gitignore", "stdin", "stdout", "stderr", "stdlib", "plugin", "plugins", "webhook",
  "webhooks", "endpoint", "endpoints", "payload", "payloads", "schema", "schemas", "tokenizer", "tokenize",
  "tokenization", "stemmer", "stemming", "embedding", "embeddings", "autocomplete", "dropdown", "dropdowns",
  "checkbox", "checkboxes", "popover", "popovers", "tooltip", "tooltips", "overlay", "overlays", "sidebar", "navbar",
  "viewport", "hotkey", "hotkeys", "keybinding", "keybindings", "clipboard", "textbox", "textarea", "codeblock",
  // Performance / architecture / data
  "debounce", "debounced", "debouncing", "throttle", "throttled", "throttling", "memoize", "memoized", "memoization",
  "idempotent", "idempotency", "upsert", "upserts", "dedupe", "deduplicate", "deduplication", "denormalize",
  "denormalized", "normalize", "serialize", "serialization", "deserialize", "deserialization", "hydrate", "hydration",
  "rehydrate", "virtualize", "virtualized", "paginate", "pagination", "prefetch", "prefetching", "lazyload", "backoff",
  "backpressure", "failover", "rollback", "rollbacks", "rollout", "rollouts", "healthcheck", "observability",
  "telemetry", "microservice", "microservices", "serverless", "autoscaling", "sharding", "sharded", "mutex", "mutexes",
  "semaphore", "semaphores", "deadlock", "deadlocks", "livelock", "multithreaded", "multithreading", "concurrency",
  "parallelism", "subprocess", "subprocesses", "goroutine", "goroutines", "threadsafe", "lockfree", "p50", "p95", "p99",
  "latencies", "throughput", "benchmark", "benchmarks", "profiler", "profiling", "overfetch", "refetch", "revalidate",
  "stateful", "stateless", "immutable", "immutability", "mutable", "polymorphism", "inheritance", "interop",
  "boilerplate", "scaffold", "scaffolding", "readonly", "typeof", "keyof", "nullable", "nullish", "undefined",
  "dataclass", "dataclasses", "pydantic", "zod", "tsconfig", "jsonl", "ndjson", "csv", "tsv", "ico", "png", "jpeg",
  "mp4", "gif", "webp", "base64", "hex", "unicode", "emoji", "emojis", "timestamp", "timestamps", "timezone",
  "timezones", "datetime", "iso", "cron", "crontab", "uptime", "downtime", "workflow", "workflows", "pipeline",
  "pipelines", "artifact", "artifacts", "subagent", "subagents", "orchestrator", "toolchain", "toolchains",
  // Casual-but-valid prompt words
  "laggy", "jittery", "janky", "glitchy", "buggy", "flaky", "crashy", "ok", "okay", "vibe", "vibes", "lol", "tbh",
  // Common C / build / system terms
  "strcpy", "sprintf", "cppflags", "cxxflags", "buildscript", "lockscreen", "touchscreen", "passphrase", "xmlhttprequest", "sigsegv", "dbg", "npe",
  "imo", "btw", "fyi", "asap", "eta", "todo", "todos", "wip", "pr", "prs", "diff", "diffs", "lgtm", "nit", "nits",
  "ux", "ui", "ai", "ml", "llm", "llms", "gpu", "cpu", "ram", "ssd", "hdd", "os", "pc", "usb", "wifi", "url", "urls",
  "uri", "uris", "regex", "param", "params", "arg", "args", "var", "vars", "func", "funcs", "impl", "init", "src",
  "dist", "lib", "libs", "util", "utils", "misc", "tmp", "temp", "docs", "doc", "app", "apps", "bool", "int", "str",
];
