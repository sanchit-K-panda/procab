import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import initSqlJs, { type Database, type SqlValue } from "sql.js";
import {
  AiConfigSchema,
  makeTemplateId,
  PromptTemplateSchema,
  SEED_TEMPLATES,
  SEED_VOCAB,
  slugify,
  VocabEntrySchema,
  type AiConfig,
  type DomainCount,
  type HistoryItem,
  type NewPromptTemplateInput,
  type NewVocabEntryInput,
  type PromptTemplate,
  type StoreStats,
  type VocabEntry,
} from "@procab/engine";
import { isEncryptedSecret, PASSTHROUGH_CIPHER, type SecretCipher } from "./secrets";

export interface OverlayConfig {
  enabled: boolean;
  clipboardWatch: boolean;
  liveFocusWatch: boolean;
  promptOnly: boolean;
  codingAgentsOnly: boolean;
  allowedAgents: string[];
  autoLocalAi: boolean;
  launchAtLogin: boolean;
  hotkey: string;
  ignoredApps: string[];
}

export interface OverlayPosition {
  x: number;
  y: number;
}

export interface OpenDbOptions {
  readonly secretCipher?: SecretCipher;
  readonly onRecovered?: (backupPath: string, reason: string) => void;
}

export const DEFAULT_HOTKEY = "CommandOrControl+Shift+Space";

const DEFAULT_OVERLAY_CONFIG: OverlayConfig = {
  enabled: true,
  clipboardWatch: true,
  liveFocusWatch: true,
  promptOnly: true,
  codingAgentsOnly: true,
  allowedAgents: [],
  autoLocalAi: true,
  launchAtLogin: false,
  hotkey: DEFAULT_HOTKEY,
  ignoredApps: [],
};

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  term TEXT NOT NULL,
  triggers_json TEXT NOT NULL,
  domains_json TEXT NOT NULL,
  context_json TEXT NOT NULL,
  definition TEXT NOT NULL,
  contrast TEXT NOT NULL DEFAULT '',
  example_before TEXT NOT NULL DEFAULT '',
  example_after TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 5,
  source TEXT NOT NULL DEFAULT 'seed',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt TEXT NOT NULL,
  rewritten TEXT NOT NULL DEFAULT '',
  score_overall INTEGER NOT NULL DEFAULT 0,
  task_label TEXT NOT NULL DEFAULT 'General',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'user',
  updated_at TEXT NOT NULL
);
`;

function nowIso(): string {
  return new Date().toISOString();
}

function rowToEntry(row: SqlValue[]): VocabEntry {
  return VocabEntrySchema.parse({
    id: String(row[0]),
    term: String(row[1]),
    triggers: JSON.parse(String(row[2])) as string[],
    domains: JSON.parse(String(row[3])) as string[],
    context_keywords: JSON.parse(String(row[4])) as string[],
    definition: String(row[5]),
    contrast: String(row[6] ?? ""),
    example_before: String(row[7] ?? ""),
    example_after: String(row[8] ?? ""),
    priority: Number(row[9] ?? 5),
    source: row[10] === "user" ? "user" : "seed",
  });
}

const SEED_STAMP_KEY = "seed_stamp";
const TEMPLATE_STAMP_KEY = "template_stamp";
const OVERLAY_POSITION_KEY = "overlay_position";
const CUSTOM_SPELL_WORDS_KEY = "custom_spell_words";

export class DesktopDb {
  private readonly filePath: string;
  private readonly db: Database;
  private readonly secretCipher: SecretCipher;
  readonly recoveredFromCorrupt: boolean;

  private constructor(
    filePath: string,
    db: Database,
    secretCipher: SecretCipher,
    recoveredFromCorrupt: boolean,
  ) {
    this.filePath = filePath;
    this.db = db;
    this.secretCipher = secretCipher;
    this.recoveredFromCorrupt = recoveredFromCorrupt;
  }

  static async open(filePath: string, opts?: OpenDbOptions): Promise<DesktopDb> {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const SQL = await initSqlJs({
      locateFile(file: string) {
        try {
          const req = typeof require === "function" ? require : createRequire(import.meta.url);
          const resolved = path.join(path.dirname(req.resolve("sql.js/dist/sql-wasm.js")), file);
          const unpacked = resolved.includes("app.asar")
            ? resolved.replace("app.asar", "app.asar.unpacked")
            : resolved;
          return fs.existsSync(unpacked) ? unpacked : resolved;
        } catch {
          return file;
        }
      },
    });
    const secretCipher = opts?.secretCipher ?? PASSTHROUGH_CIPHER;

    let db: Database;
    let recovered = false;
    const hasExisting = fs.existsSync(filePath);

    if (hasExisting) {
      try {
        const existing = fs.readFileSync(filePath);
        db = new SQL.Database(existing);
        const check = db.exec("PRAGMA quick_check");
        const status = String(check[0]?.values[0]?.[0] ?? "").toLowerCase();
        if (status && status !== "ok") {
          throw new Error(`SQLite quick_check failed: ${status}`);
        }
        db.run(SCHEMA_SQL);
      } catch (err) {
        recovered = true;
        const backupPath = `${filePath}.corrupt-${Date.now()}.bak`;
        try {
          fs.copyFileSync(filePath, backupPath);
        } catch {
          // Ignore backup failure on unreadable disk state.
        }
        const reason = err instanceof Error ? err.message : String(err);
        opts?.onRecovered?.(backupPath, reason);
        db = new SQL.Database();
        db.run(SCHEMA_SQL);
      }
    } else {
      db = new SQL.Database();
      db.run(SCHEMA_SQL);
    }

    const instance = new DesktopDb(filePath, db, secretCipher, recovered);
    const expectedStamp = `v2.3:${SEED_VOCAB.length}`;
    if (!hasExisting || recovered || instance.getRawSetting(SEED_STAMP_KEY) !== expectedStamp) {
      instance.syncSeed(SEED_VOCAB, expectedStamp);
    }
    const expectedTplStamp = `tpl-v1:${SEED_TEMPLATES.length}`;
    if (!hasExisting || recovered || instance.getRawSetting(TEMPLATE_STAMP_KEY) !== expectedTplStamp) {
      instance.syncTemplates(SEED_TEMPLATES, expectedTplStamp);
    }
    return instance;
  }

  private getRawSetting(key: string): string | null {
    const res = this.db.exec("SELECT value FROM settings WHERE key = ? LIMIT 1", [key]);
    const val = res[0]?.values[0]?.[0];
    return typeof val === "string" ? val : null;
  }

  private setRawSetting(key: string, value: string): void {
    this.db.run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, value],
    );
  }

  private persist(): void {
    const bytes = this.db.export();
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(bytes));
    try {
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Windows antivirus / Defender can transiently lock renameSync; copy + unlink safely.
      fs.copyFileSync(tmpPath, this.filePath);
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure on temp file.
      }
    }
  }

  syncSeed(seed: readonly VocabEntry[], stamp = `v2.3:${seed.length}`): void {
    const ts = nowIso();
    const stmt = this.db.prepare(`
      INSERT INTO entries (
        id, term, triggers_json, domains_json, context_json, definition,
        contrast, example_before, example_after, priority, source, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?)
      ON CONFLICT(id) DO UPDATE SET
        term = excluded.term,
        triggers_json = excluded.triggers_json,
        domains_json = excluded.domains_json,
        context_json = excluded.context_json,
        definition = excluded.definition,
        contrast = excluded.contrast,
        example_before = excluded.example_before,
        example_after = excluded.example_after,
        priority = excluded.priority,
        updated_at = excluded.updated_at
      WHERE entries.source = 'seed'
    `);
    try {
      this.db.run("BEGIN");
      for (const e of seed) {
        stmt.run([
          e.id,
          e.term,
          JSON.stringify(e.triggers),
          JSON.stringify(e.domains),
          JSON.stringify(e.context_keywords),
          e.definition,
          e.contrast,
          e.example_before,
          e.example_after,
          e.priority,
          ts,
        ]);
      }
      this.setRawSetting(SEED_STAMP_KEY, stamp);
      this.db.run("COMMIT");
    } catch (err) {
      this.db.run("ROLLBACK");
      throw err;
    } finally {
      stmt.free();
    }
    this.persist();
  }

  listEntries(opts?: { query?: string; domain?: string; limit?: number }): VocabEntry[] {
    const res = this.db.exec(`
      SELECT id, term, triggers_json, domains_json, context_json, definition,
             contrast, example_before, example_after, priority, source
      FROM entries
      ORDER BY source DESC, priority DESC, term ASC
    `);
    const rows = res[0]?.values ?? [];
    let entries = rows.map(rowToEntry);

    const dom = opts?.domain?.trim().toLowerCase();
    if (dom) {
      entries = entries.filter((e) => e.domains.includes(dom));
    }
    const q = opts?.query?.trim().toLowerCase();
    if (q) {
      const scored = entries
        .map((e) => {
          let score = 0;
          if (e.term.toLowerCase() === q || e.id === q) score += 100;
          else if (e.term.toLowerCase().includes(q)) score += 40;
          if (e.triggers.some((t) => t.toLowerCase().includes(q))) score += 25;
          if (e.definition.toLowerCase().includes(q)) score += 10;
          if (e.contrast.toLowerCase().includes(q)) score += 6;
          if (e.context_keywords.some((k) => k.includes(q))) score += 4;
          return { entry: e, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || b.entry.priority - a.entry.priority);
      entries = scored.map((x) => x.entry);
    }

    const limit = Math.max(1, Math.min(500, opts?.limit ?? 350));
    return entries.slice(0, limit);
  }

  upsertUserEntry(input: NewVocabEntryInput): VocabEntry {
    const id = (input.id?.trim().toLowerCase() || `${input.domains[0] ?? "custom"}-${slugify(input.term)}`).slice(0, 80);
    const entry = VocabEntrySchema.parse({ ...input, id, source: "user" });
    this.db.run(
      `
      INSERT INTO entries (
        id, term, triggers_json, domains_json, context_json, definition,
        contrast, example_before, example_after, priority, source, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'user', ?)
      ON CONFLICT(id) DO UPDATE SET
        term = excluded.term,
        triggers_json = excluded.triggers_json,
        domains_json = excluded.domains_json,
        context_json = excluded.context_json,
        definition = excluded.definition,
        contrast = excluded.contrast,
        example_before = excluded.example_before,
        example_after = excluded.example_after,
        priority = excluded.priority,
        source = 'user',
        updated_at = excluded.updated_at
      `,
      [
        entry.id,
        entry.term,
        JSON.stringify(entry.triggers),
        JSON.stringify(entry.domains),
        JSON.stringify(entry.context_keywords),
        entry.definition,
        entry.contrast,
        entry.example_before,
        entry.example_after,
        entry.priority,
        nowIso(),
      ],
    );
    this.persist();
    return entry;
  }

  removeEntry(id: string): boolean {
    const cleanId = id.trim().toLowerCase();
    if (!this.existsUserEntry(cleanId)) return false;
    this.db.run("DELETE FROM entries WHERE id = ? AND source = 'user'", [cleanId]);
    this.persist();
    return true;
  }

  private existsUserEntry(id: string): boolean {
    const res = this.db.exec("SELECT 1 FROM entries WHERE id = ? AND source = 'user'", [id]);
    return (res[0]?.values.length ?? 0) > 0;
  }

  addHistory(item: { prompt: string; rewritten: string; scoreOverall: number; taskLabel: string }): HistoryItem {
    const ts = nowIso();
    this.db.run(
      "INSERT INTO history (prompt, rewritten, score_overall, task_label, created_at) VALUES (?, ?, ?, ?, ?)",
      [item.prompt, item.rewritten, Math.round(item.scoreOverall), item.taskLabel, ts],
    );
    // Keep last 200 snapshots so the DB stays fast forever.
    this.db.run(
      "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 200)",
    );
    const idRes = this.db.exec("SELECT last_insert_rowid()");
    const id = Number(idRes[0]?.values[0]?.[0] ?? 0);
    this.persist();
    return {
      id,
      prompt: item.prompt,
      rewritten: item.rewritten,
      scoreOverall: Math.round(item.scoreOverall),
      taskLabel: item.taskLabel,
      createdAt: ts,
    };
  }

  listHistory(limit = 40): HistoryItem[] {
    const res = this.db.exec(
      "SELECT id, prompt, rewritten, score_overall, task_label, created_at FROM history ORDER BY id DESC LIMIT ?",
      [Math.max(1, Math.min(200, limit))],
    );
    return (res[0]?.values ?? []).map((row) => ({
      id: Number(row[0]),
      prompt: String(row[1]),
      rewritten: String(row[2] ?? ""),
      scoreOverall: Number(row[3] ?? 0),
      taskLabel: String(row[4] ?? "General"),
      createdAt: String(row[5]),
    }));
  }

  clearHistory(): void {
    this.db.run("DELETE FROM history");
    this.persist();
  }

  getAiConfig(): AiConfig {
    const raw = this.getRawSetting("ai_config");
    if (!raw) return AiConfigSchema.parse({});
    try {
      const parsed = AiConfigSchema.parse(JSON.parse(raw));
      const storedKey = parsed.apiKey;
      const decryptedKey = this.secretCipher.decrypt(storedKey);
      // Seamlessly upgrade legacy plaintext API keys to OS-encrypted format when encryption is available.
      if (storedKey && !isEncryptedSecret(storedKey)) {
        const encrypted = this.secretCipher.encrypt(storedKey);
        if (encrypted !== storedKey) {
          this.setRawSetting("ai_config", JSON.stringify({ ...parsed, apiKey: encrypted }));
          this.persist();
        }
      }
      return { ...parsed, apiKey: decryptedKey };
    } catch {
      return AiConfigSchema.parse({});
    }
  }

  setAiConfig(config: AiConfig): AiConfig {
    const valid = AiConfigSchema.parse(config);
    const stored: AiConfig = {
      ...valid,
      apiKey: this.secretCipher.encrypt(valid.apiKey),
    };
    this.setRawSetting("ai_config", JSON.stringify(stored));
    this.persist();
    return valid;
  }

  getOverlayConfig(): OverlayConfig {
    const raw = this.getRawSetting("overlay_config");
    if (!raw) return { ...DEFAULT_OVERLAY_CONFIG, allowedAgents: [], ignoredApps: [] };
    try {
      const parsed = JSON.parse(raw) as Partial<OverlayConfig>;
      const ignoredApps = Array.isArray(parsed.ignoredApps)
        ? [
            ...new Set(
              parsed.ignoredApps
                .filter((a): a is string => typeof a === "string")
                .map((a) => a.trim().toLowerCase())
                .filter(Boolean),
            ),
          ].slice(0, 60)
        : [];
      const allowedAgents = Array.isArray(parsed.allowedAgents)
        ? [
            ...new Set(
              parsed.allowedAgents
                .filter((a): a is string => typeof a === "string")
                .map((a) => a.trim().toLowerCase())
                .filter(Boolean),
            ),
          ].slice(0, 60)
        : [];
      const hotkey =
        typeof parsed.hotkey === "string" && parsed.hotkey.trim().length > 0
          ? parsed.hotkey.trim()
          : DEFAULT_OVERLAY_CONFIG.hotkey;
      return {
        enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_OVERLAY_CONFIG.enabled,
        clipboardWatch:
          typeof parsed.clipboardWatch === "boolean"
            ? parsed.clipboardWatch
            : DEFAULT_OVERLAY_CONFIG.clipboardWatch,
        liveFocusWatch:
          typeof parsed.liveFocusWatch === "boolean"
            ? parsed.liveFocusWatch
            : DEFAULT_OVERLAY_CONFIG.liveFocusWatch,
        promptOnly:
          typeof parsed.promptOnly === "boolean" ? parsed.promptOnly : DEFAULT_OVERLAY_CONFIG.promptOnly,
        codingAgentsOnly:
          typeof parsed.codingAgentsOnly === "boolean"
            ? parsed.codingAgentsOnly
            : DEFAULT_OVERLAY_CONFIG.codingAgentsOnly,
        allowedAgents,
        autoLocalAi:
          typeof parsed.autoLocalAi === "boolean" ? parsed.autoLocalAi : DEFAULT_OVERLAY_CONFIG.autoLocalAi,
        launchAtLogin:
          typeof parsed.launchAtLogin === "boolean" ? parsed.launchAtLogin : DEFAULT_OVERLAY_CONFIG.launchAtLogin,
        hotkey,
        ignoredApps,
      };
    } catch {
      return { ...DEFAULT_OVERLAY_CONFIG, allowedAgents: [], ignoredApps: [] };
    }
  }

  setOverlayConfig(config: OverlayConfig): OverlayConfig {
    const valid: OverlayConfig = {
      enabled: Boolean(config.enabled),
      clipboardWatch: Boolean(config.clipboardWatch),
      liveFocusWatch: Boolean(config.liveFocusWatch),
      promptOnly: Boolean(config.promptOnly),
      codingAgentsOnly: Boolean(config.codingAgentsOnly),
      allowedAgents: [
        ...new Set(
          (config.allowedAgents ?? [])
            .filter((a): a is string => typeof a === "string")
            .map((a) => a.trim().toLowerCase())
            .filter(Boolean),
        ),
      ].slice(0, 60),
      autoLocalAi: Boolean(config.autoLocalAi),
      launchAtLogin: Boolean(config.launchAtLogin),
      hotkey: config.hotkey?.trim() || DEFAULT_OVERLAY_CONFIG.hotkey,
      ignoredApps: [
        ...new Set(
          (config.ignoredApps ?? [])
            .filter((a): a is string => typeof a === "string")
            .map((a) => a.trim().toLowerCase())
            .filter(Boolean),
        ),
      ].slice(0, 60),
    };
    this.setRawSetting("overlay_config", JSON.stringify(valid));
    this.persist();
    return valid;
  }

  getCustomSpellWords(): string[] {
    const raw = this.getRawSetting(CUSTOM_SPELL_WORDS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return [...new Set(parsed.map((w) => String(w).trim().toLowerCase()).filter(Boolean))].sort();
    } catch {
      return [];
    }
  }

  addCustomSpellWord(word: string): string[] {
    const clean = word.trim().toLowerCase();
    const current = this.getCustomSpellWords();
    if (!clean || clean.length > 64) return current;
    const next = [...new Set([...current, clean])].sort();
    this.setRawSetting(CUSTOM_SPELL_WORDS_KEY, JSON.stringify(next));
    this.persist();
    return next;
  }

  removeCustomSpellWord(word: string): string[] {
    const clean = word.trim().toLowerCase();
    const next = this.getCustomSpellWords().filter((w) => w !== clean);
    this.setRawSetting(CUSTOM_SPELL_WORDS_KEY, JSON.stringify(next));
    this.persist();
    return next;
  }

  syncTemplates(templates: readonly PromptTemplate[], stamp = `tpl-v1:${templates.length}`): void {
    const ts = nowIso();
    const stmt = this.db.prepare(`
      INSERT INTO templates (id, title, category, description, body, source, updated_at)
      VALUES (?, ?, ?, ?, ?, 'seed', ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        description = excluded.description,
        body = excluded.body,
        updated_at = excluded.updated_at
      WHERE templates.source = 'seed'
    `);
    try {
      this.db.run("BEGIN");
      for (const t of templates) {
        stmt.run([t.id, t.title, t.category, t.description, t.body, ts]);
      }
      this.setRawSetting(TEMPLATE_STAMP_KEY, stamp);
      this.db.run("COMMIT");
    } catch (err) {
      this.db.run("ROLLBACK");
      throw err;
    } finally {
      stmt.free();
    }
    this.persist();
  }

  listTemplates(): PromptTemplate[] {
    const res = this.db.exec(`
      SELECT id, title, category, description, body, source
      FROM templates
      ORDER BY source DESC, category ASC, title ASC
    `);
    const rows = res[0]?.values ?? [];
    return rows.map((row) =>
      PromptTemplateSchema.parse({
        id: String(row[0]),
        title: String(row[1]),
        category: String(row[2]),
        description: String(row[3] ?? ""),
        body: String(row[4]),
        source: row[5] === "user" ? "user" : "seed",
      }),
    );
  }

  upsertTemplate(input: NewPromptTemplateInput): PromptTemplate {
    const id = makeTemplateId(input);
    const tpl = PromptTemplateSchema.parse({ ...input, id, source: "user" });
    this.db.run(
      `
      INSERT INTO templates (id, title, category, description, body, source, updated_at)
      VALUES (?, ?, ?, ?, ?, 'user', ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        description = excluded.description,
        body = excluded.body,
        source = 'user',
        updated_at = excluded.updated_at
      `,
      [tpl.id, tpl.title, tpl.category, tpl.description, tpl.body, nowIso()],
    );
    this.persist();
    return tpl;
  }

  removeTemplate(id: string): boolean {
    const cleanId = id.trim().toLowerCase();
    const res = this.db.exec("SELECT 1 FROM templates WHERE id = ? AND source = 'user'", [cleanId]);
    if ((res[0]?.values.length ?? 0) === 0) return false;
    this.db.run("DELETE FROM templates WHERE id = ? AND source = 'user'", [cleanId]);
    this.persist();
    return true;
  }

  getOverlayPosition(): OverlayPosition | null {
    const raw = this.getRawSetting(OVERLAY_POSITION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<OverlayPosition>;
      if (typeof parsed.x === "number" && Number.isFinite(parsed.x) && typeof parsed.y === "number" && Number.isFinite(parsed.y)) {
        return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
      }
      return null;
    } catch {
      return null;
    }
  }

  setOverlayPosition(pos: OverlayPosition | null): void {
    if (!pos) {
      this.db.run("DELETE FROM settings WHERE key = ?", [OVERLAY_POSITION_KEY]);
      this.persist();
      return;
    }
    this.setRawSetting(
      OVERLAY_POSITION_KEY,
      JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }),
    );
    this.persist();
  }

  getStats(): StoreStats {
    const all = this.listEntries({ limit: 500 });
    const seedEntries = all.filter((e) => e.source === "seed").length;
    const userEntries = all.length - seedEntries;
    const triggers = all.reduce((acc, e) => acc + e.triggers.length, 0);
    const domainCounts = new Map<string, number>();
    for (const e of all) {
      for (const d of e.domains) domainCounts.set(d, (domainCounts.get(d) ?? 0) + 1);
    }
    const domains: DomainCount[] = [...domainCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([domain, count]) => ({ domain, count }));

    const hist = this.db.exec("SELECT COUNT(*), COALESCE(AVG(score_overall), 0) FROM history");
    const historyCount = Number(hist[0]?.values[0]?.[0] ?? 0);
    const avgScore = Math.round(Number(hist[0]?.values[0]?.[1] ?? 0));

    return { entries: all.length, seedEntries, userEntries, triggers, historyCount, avgScore, domains };
  }

  close(): void {
    this.persist();
    this.db.close();
  }
}
