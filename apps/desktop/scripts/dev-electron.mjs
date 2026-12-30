import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

const viteProc = spawn("npx", ["vite", "--config", "apps/desktop/vite.config.ts"], {
  cwd: repoRoot,
  stdio: "inherit",
  shell: true,
});

await new Promise((r) => setTimeout(r, 1800));

const electronProc = spawn("npx", ["electron", "apps/desktop/dist-electron/main.cjs"], {
  cwd: repoRoot,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, PROCAB_DEV_URL: "http://127.0.0.1:5173" },
});

const cleanup = () => {
  electronProc.kill();
  viteProc.kill();
  process.exit(0);
};
electronProc.on("close", cleanup);
process.on("SIGINT", cleanup);
