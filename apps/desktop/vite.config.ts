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
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            (id.includes("node_modules/@codemirror") &&
              !id.includes("@codemirror/lang-javascript") &&
              !id.includes("@codemirror/lang-python") &&
              !id.includes("@codemirror/lang-rust") &&
              !id.includes("@codemirror/lang-go") &&
              !id.includes("@codemirror/lang-java") &&
              !id.includes("@codemirror/lang-cpp") &&
              !id.includes("@codemirror/lang-sql") &&
              !id.includes("@codemirror/lang-json") &&
              !id.includes("@codemirror/lang-html") &&
              !id.includes("@codemirror/lang-css") &&
              !id.includes("@codemirror/lang-yaml") &&
              !id.includes("@codemirror/lang-xml")) ||
            id.includes("node_modules/@lezer/common") ||
            id.includes("node_modules/@lezer/highlight") ||
            id.includes("node_modules/@lezer/markdown")
          ) {
            return "vendor-codemirror";
          }
          if (id.includes("node_modules/framer-motion")) {
            return "vendor-motion";
          }
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
});
