import { describe, expect, it } from "vitest";
import { formatOverlayError, shouldApplyIncomingStage } from "./overlayHelpers";

describe("formatOverlayError", () => {
  it("strips Electron IPC prefixes and maps offline Ollama cleanly", () => {
    const err = new Error(
      "Error invoking remote method 'procab:ai:rewrite': Could not reach Ollama (http://127.0.0.1:11434).",
    );
    expect(formatOverlayError(err)).toBe(
      "Ollama offline — start Ollama or switch to API in Settings",
    );
  });

  it("handles empty, non-Error, and overly long messages safely", () => {
    expect(formatOverlayError("")).toBe("AI request failed");
    expect(formatOverlayError(null)).toBe("AI request failed");
    const long = "x".repeat(120);
    const out = formatOverlayError(new Error(long));
    expect(out.length).toBe(70);
    expect(out.endsWith("…")).toBe(true);
  });
});

describe("shouldApplyIncomingStage", () => {
  it("ignores echo events matching current stage or arriving mid-shrink", () => {
    expect(shouldApplyIncomingStage("pill", "pill", false)).toBe(false);
    expect(shouldApplyIncomingStage("orb", "card", true)).toBe(false);
    expect(shouldApplyIncomingStage("orb", "card", false)).toBe(true);
  });
});
