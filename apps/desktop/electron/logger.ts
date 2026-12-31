import fs from "node:fs";
import path from "node:path";

const MAX_LOG_BYTES = 512 * 1024;

export type LogLevel = "INFO" | "WARN" | "ERROR";

export class DesktopLogger {
  private readonly filePath: string;

  constructor(logDir: string, fileName = "procab.log") {
    this.filePath = path.join(logDir, fileName);
  }

  get path(): string {
    return this.filePath;
  }

  log(level: LogLevel, scope: string, message: string, meta?: Record<string, unknown>): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      this.rotateIfNeeded();
      const extra = meta ? ` ${JSON.stringify(meta)}` : "";
      const line = `${new Date().toISOString()} [${level}] [${scope}] ${message}${extra}\n`;
      fs.appendFileSync(this.filePath, line, "utf8");
    } catch {
      // Never throw from logging.
    }
  }

  info(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.log("INFO", scope, message, meta);
  }

  warn(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.log("WARN", scope, message, meta);
  }

  error(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.log("ERROR", scope, message, meta);
  }

  readTail(maxLines = 30): string[] {
    try {
      if (!fs.existsSync(this.filePath)) return [];
      const content = fs.readFileSync(this.filePath, "utf8");
      const lines = content.split(/\r?\n/).filter(Boolean);
      return lines.slice(-Math.max(1, maxLines));
    } catch {
      return [];
    }
  }

  private rotateIfNeeded(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const stat = fs.statSync(this.filePath);
      if (stat.size < MAX_LOG_BYTES) return;
      const backup = `${this.filePath}.1`;
      if (fs.existsSync(backup)) fs.unlinkSync(backup);
      fs.renameSync(this.filePath, backup);
    } catch {
      // Ignore transient rotation errors.
    }
  }
}
