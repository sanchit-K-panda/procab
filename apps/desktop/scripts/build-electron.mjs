import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(desktopDir, "../..");
const outDir = path.join(desktopDir, "dist-electron");

const shared = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  sourcemap: true,
  external: ["electron", "sql.js"],
  alias: {
    "@procab/engine": path.join(repoRoot, "packages/engine/src/index.ts"),
  },
};

await Promise.all([
  build({
    ...shared,
    entryPoints: [path.join(desktopDir, "electron/main.ts")],
    outfile: path.join(outDir, "main.cjs"),
  }),
  build({
    ...shared,
    entryPoints: [path.join(desktopDir, "electron/preload.ts")],
    outfile: path.join(outDir, "preload.cjs"),
  }),
]);

fs.copyFileSync(
  path.join(desktopDir, "electron/uia-watcher.ps1"),
  path.join(outDir, "uia-watcher.ps1"),
);

const assetsSrc = path.join(desktopDir, "electron/assets");
const assetsDst = path.join(outDir, "assets");
fs.mkdirSync(assetsDst, { recursive: true });
for (const file of ["icon.ico", "icon.png", "tray.png"]) {
  fs.copyFileSync(path.join(assetsSrc, file), path.join(assetsDst, file));
}

console.log("Built Electron main.cjs + preload.cjs + uia-watcher.ps1 + assets");
