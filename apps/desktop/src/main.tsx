import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { OverlayWidget } from "./components/OverlayWidget";
import { CrayonFilters } from "./components/CrayonMark";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Root element '#root' not found.");
}

const isOverlayMode = new URLSearchParams(window.location.search).get("mode") === "overlay";
if (isOverlayMode) {
  document.body.classList.add("overlay-mode");
}

createRoot(rootEl).render(
  <StrictMode>
    <CrayonFilters />
    {isOverlayMode ? <OverlayWidget /> : <App />}
  </StrictMode>,
);
