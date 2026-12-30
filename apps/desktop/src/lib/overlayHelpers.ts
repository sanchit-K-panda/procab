/**
 * Pure helpers for overlay error cleanup and stage transition guarding.
 */
export function formatOverlayError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "AI request failed";
  const cleaned = msg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "").trim();
  if (!cleaned) return "AI request failed";
  if (/could not reach ollama|econnrefused|fetch failed/i.test(cleaned)) {
    return "Ollama offline — start Ollama or switch to API in Settings";
  }
  return cleaned.length > 72 ? `${cleaned.slice(0, 69)}…` : cleaned;
}

export function shouldApplyIncomingStage(
  current: "orb" | "pill" | "card",
  incoming: "orb" | "pill" | "card",
  pendingShrink: boolean,
): boolean {
  if (pendingShrink) return false;
  return current !== incoming;
}
