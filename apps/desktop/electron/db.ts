import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database, type SqlValue } from "sql.js";
import {
  AiConfigSchema,
  SEED_VOCAB,
  slugify,
  VocabEntrySchema,
  type AiConfig,
  type DomainCount,
  type HistoryItem,
  type NewVocabEntryInput,
  type StoreStats,
  type VocabEntry,
} from "@procab/engine";

export interface OverlayConfig {
  enabled: boolean;
  clipboardWatch: boolean;
  liveFocusWatch: boolean;
  promptOnly: boolean;
}

const DEFAULT_OVERLAY_CONFIG: OverlayConfig = {
  enabled: true,
  clipboardWatch: true,
  liveFocusWatch: true,
  promptOnly: true,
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

export class DesktopDb {
  private readonly filePath: string;
  private readonly db: Database;

  private constructor(filePath: string, db: Database) {
    this.filePath = filePath;
    this.db = db;
  }

  static async open(filePath: string): Promise<DesktopDb> {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const SQL = await initSqlJs();
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath) : undefined;
    const db = existing ? new SQL.Database(existing) : new SQL.Database();
    db.run(SCHEMA_SQL);
    const instance = new DesktopDb(filePath, db);
    const expectedStamp = `v2.3:${SEED_VOCAB.length}`;
    if (!existing || instance.getRawSetting(SEED_STAMP_KEY) !== expectedStamp) {
      instance.syncSeed(SEED_VOCAB, expectedStamp);
    }
    return instance;
  }

  private getRawSetting(key: string): string | null {
    const res = this.db.exec("SELECT value FROM settings WHERE key = ? LIMIT 1", [key]);
    const val = res[0]?.values[0]?.[0];
    return typeof val === "string" ? val : null;
  }

  private persist(): void {
    const bytes = this.db.export();
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(bytes));
    fs.renameSync(tmpPath, this.filePath);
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
      this.db.run(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [SEED_STAMP_KEY, stamp],
      );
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
    const res = this.db.exec("SELECT value FROM settings WHERE key = 'ai_config'");
    const raw = res[0]?.values[0]?.[0];
    if (typeof raw !== "string") return AiConfigSchema.parse({});
    try {
      return AiConfigSchema.parse(JSON.parse(raw));
    } catch {
      return AiConfigSchema.parse({});
    }
  }

  setAiConfig(config: AiConfig): AiConfig {
    const valid = AiConfigSchema.parse(config);
    this.db.run(
      "INSERT INTO settings (key, value) VALUES ('ai_config', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [JSON.stringify(valid)],
    );
    this.persist();
    return valid;
  }

  getOverlayConfig(): OverlayConfig {
    const res = this.db.exec("SELECT value FROM settings WHERE key = 'overlay_config'");
    const raw = res[0]?.values[0]?.[0];
    if (typeof raw !== "string") return { ...DEFAULT_OVERLAY_CONFIG };
    try {
      const parsed = JSON.parse(raw) as Partial<OverlayConfig>;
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
      };
    } catch {
      return { ...DEFAULT_OVERLAY_CONFIG };
    }
  }

  setOverlayConfig(config: OverlayConfig): OverlayConfig {
    const valid: OverlayConfig = {
      enabled: Boolean(config.enabled),
      clipboardWatch: Boolean(config.clipboardWatch),
      liveFocusWatch: Boolean(config.liveFocusWatch),
      promptOnly: Boolean(config.promptOnly),
    };
    this.db.run(
      "INSERT INTO settings (key, value) VALUES ('overlay_config', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [JSON.stringify(valid)],
    );
    this.persist();
    return valid;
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
