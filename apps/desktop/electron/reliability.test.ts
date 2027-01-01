import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AiConfigSchema } from "@procab/engine";
import { DesktopDb } from "./db";
import { DesktopLogger } from "./logger";
import { createSafeStorageCipher, isEncryptedSecret } from "./secrets";
import { computeWatcherRestartDelay } from "./watcherSupervisor";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "procab-phase1-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function createMockSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain: string) => Buffer.from(`SEALED:${plain}`, "utf8"),
    decryptString: (buf: Buffer) => {
      const s = buf.toString("utf8");
      if (!s.startsWith("SEALED:")) throw new Error("Bad ciphertext");
      return s.slice("SEALED:".length);
    },
  };
}

describe("createSafeStorageCipher", () => {
  it("encrypts and decrypts secrets and handles corrupted ciphertext safely", () => {
    const cipher = createSafeStorageCipher(createMockSafeStorage());
    const enc = cipher.encrypt("sk-live-secret-123");
    expect(isEncryptedSecret(enc)).toBe(true);
    expect(enc).not.toContain("sk-live-secret-123");
    expect(cipher.decrypt(enc)).toBe("sk-live-secret-123");
    expect(cipher.decrypt("enc:v1:not-valid-sealed-payload")).toBe("");
    expect(cipher.decrypt("legacy-plain-key")).toBe("legacy-plain-key");
  });
});

describe("computeWatcherRestartDelay", () => {
  it("backs off exponentially and halts after maxRestarts", () => {
    expect(computeWatcherRestartDelay(1)).toBe(1000);
    expect(computeWatcherRestartDelay(2)).toBe(2000);
    expect(computeWatcherRestartDelay(3)).toBe(4000);
    expect(computeWatcherRestartDelay(4)).toBe(8000);
    expect(computeWatcherRestartDelay(5)).toBe(16000);
    expect(computeWatcherRestartDelay(6)).toBeNull();
  });
});

describe("DesktopDb reliability", () => {
  it("backs up and recovers cleanly from a corrupted SQLite file", async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, "procab.db");
    fs.writeFileSync(dbPath, "THIS IS CORRUPTED GARBAGE BYTES NOT SQLITE");

    let recoveredBackup = "";
    const db = await DesktopDb.open(dbPath, {
      onRecovered(backupPath) {
        recoveredBackup = backupPath;
      },
    });

    expect(db.recoveredFromCorrupt).toBe(true);
    expect(recoveredBackup).toContain(".corrupt-");
    expect(fs.existsSync(recoveredBackup)).toBe(true);
    expect(db.getStats().entries).toBeGreaterThan(100);
    db.close();
  });

  it("encrypts API keys at rest and persists overlay position", async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, "procab.db");
    const cipher = createSafeStorageCipher(createMockSafeStorage());

    const db = await DesktopDb.open(dbPath, { secretCipher: cipher });
    const cfg = AiConfigSchema.parse({ provider: "openai_compat", apiKey: "sk-test-999" });
    db.setAiConfig(cfg);
    db.setOverlayPosition({ x: 412, y: 218 });
    db.close();

    // Raw DB bytes must not store the plaintext API key
    const rawBytes = fs.readFileSync(dbPath).toString("latin1");
    expect(rawBytes).not.toContain("sk-test-999");
    expect(rawBytes).toContain("enc:v1:");

    const reopened = await DesktopDb.open(dbPath, { secretCipher: cipher });
    expect(reopened.getAiConfig().apiKey).toBe("sk-test-999");
    expect(reopened.getOverlayPosition()).toEqual({ x: 412, y: 218 });
    reopened.setOverlayPosition(null);
    expect(reopened.getOverlayPosition()).toBeNull();
    reopened.close();
  });

  it("persists custom spell words, prompt templates, and extended overlay config", async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, "procab.db");
    const db = await DesktopDb.open(dbPath);

    // Custom spell words
    expect(db.addCustomSpellWord("Procab")).toEqual(["procab"]);
    expect(db.addCustomSpellWord("  Zustand ")).toEqual(["procab", "zustand"]);
    expect(db.removeCustomSpellWord("procab")).toEqual(["zustand"]);

    // Prompt templates (seeded + user CRUD)
    const seeded = db.listTemplates();
    expect(seeded.length).toBeGreaterThanOrEqual(6);
    const created = db.upsertTemplate({
      title: "Custom Release Checklist",
      category: "Release",
      description: "Pre-release audit",
      body: "### Task\nVerify release notes and checksums.",
    });
    expect(created.source).toBe("user");
    expect(db.removeTemplate("seed-bug-fix")).toBe(false);
    expect(db.removeTemplate(created.id)).toBe(true);

    // Extended OverlayConfig
    const saved = db.setOverlayConfig({
      enabled: true,
      clipboardWatch: true,
      liveFocusWatch: true,
      promptOnly: true,
      codingAgentsOnly: true,
      allowedAgents: ["Replit.com", "  ai.internal.corp ", "replit.com"],
      autoLocalAi: true,
      launchAtLogin: true,
      hotkey: "CommandOrControl+Alt+Space",
      ignoredApps: ["Discord", "  whatsapp ", "discord"],
    });
    expect(saved.codingAgentsOnly).toBe(true);
    expect(saved.allowedAgents).toEqual(["replit.com", "ai.internal.corp"]);
    expect(saved.autoLocalAi).toBe(true);
    expect(saved.launchAtLogin).toBe(true);
    expect(saved.hotkey).toBe("CommandOrControl+Alt+Space");
    expect(saved.ignoredApps).toEqual(["discord", "whatsapp"]);

    // Non-string entries in legacy/corrupt JSON rows must be dropped.
    db.setOverlayConfig({
      ...saved,
      allowedAgents: [null as unknown as string, 123 as unknown as string, "replit.com"],
    });
    expect(db.getOverlayConfig().allowedAgents).toEqual(["replit.com"]);
    db.close();
  });
});

describe("DesktopLogger", () => {
  it("writes structured log entries cleanly", () => {
    const dir = makeTempDir();
    const log = new DesktopLogger(dir);
    log.info("boot", "Started", { version: "2.0.0" });
    const content = fs.readFileSync(log.path, "utf8");
    expect(content).toContain("[INFO] [boot] Started");
    expect(content).toContain('"version":"2.0.0"');
  });
});
