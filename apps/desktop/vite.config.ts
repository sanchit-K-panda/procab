import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const desktopDir = __dirname;
const repoRoot = path.resolve(desktopDir, "../..");

export default defineConfig({
  root: desktopDir,
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(desktopDir, "src"),
      "@procab/engine": path.resolve(repoRoot, "packages/engine/src/index.ts"),
      // `dictionary-en` only exports index.js, so deep `?raw` imports go through an alias.
      "@dictionary-en": path.resolve(repoRoot, "node_modules/dictionary-en"),
    },
  },
  optimizeDeps: {
    entries: ["index.html"],
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/ollama": {
        target: "http://127.0.0.1:11434",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ollama/, ""),
        configure: (proxy) => {
          proxy.on("error", (_err, _req, res) => {
            if ("writeHead" in res && typeof res.writeHead === "function" && !res.headersSent) {
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ models: [], offline: true }));
            }
          });
        },
      },
    },
  },
  build: {
    outDir: path.resolve(desktopDir, "dist"),
    emptyOutDir: true,
  },
});
