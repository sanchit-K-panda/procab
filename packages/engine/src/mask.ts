import { normalizeToken } from "./stem";

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface Token {
  readonly raw: string;
  readonly norm: string;
  readonly start: number;
  readonly end: number;
}

export const TOKEN_RE = /[A-Za-z0-9]+(?:['\u2019-][A-Za-z0-9]+)*/g;
const URL_RE = /https?:\/\/[^\s<>)\]]+/g;
const FENCE_OPEN_RE = /^[ \t]*(`{3,}|~{3,})/;

/**
 * Identify sorted, non-overlapping ranges for fenced code blocks,
 * inline backtick code spans, and URLs so analysis leaves literal code intact.
 */
export function findMaskedRanges(text: string): TextRange[] {
  if (!text) return [];

  const ranges: TextRange[] = [];
  const len = text.length;
  let i = 0;

  while (i < len) {
    const ch = text[i];
    const atLineStart = i === 0 || text[i - 1] === "\n";

    // Fenced code blocks (``` or ~~~)
    if (atLineStart && (ch === "`" || ch === "~" || ch === " " || ch === "\t")) {
      const openMatch = FENCE_OPEN_RE.exec(text.slice(i, i + 40));
      if (openMatch && openMatch[1]) {
        const marker = openMatch[1];
        const fenceChar = marker[0] ?? "`";
        const fenceLen = marker.length;
        const firstNl = text.indexOf("\n", i + openMatch[0].length);
        const searchStart = firstNl === -1 ? len : firstNl + 1;
        const closeRe = new RegExp(`^[ \\t]*${escapeRegExp(fenceChar)}{${fenceLen},}[ \\t]*$`, "m");
        const closeMatch = closeRe.exec(text.slice(searchStart));
        let blockEnd = len;
        if (closeMatch) {
          const closeStart = searchStart + closeMatch.index;
          const closeNl = text.indexOf("\n", closeStart + closeMatch[0].length);
          blockEnd = closeNl === -1 ? len : closeNl + 1;
        }
        ranges.push({ start: i, end: blockEnd });
        i = blockEnd;
        continue;
      }
    }

    // Inline code spans (`...` or ``...``)
    if (ch === "`") {
      let runEnd = i;
      while (runEnd < len && text[runEnd] === "`") runEnd += 1;
      const ticks = "`".repeat(runEnd - i);
      const closing = text.indexOf(ticks, runEnd);
      if (closing !== -1) {
        const hasParaBreak = text.slice(runEnd, closing).includes("\n\n");
        if (!hasParaBreak) {
          const end = closing + ticks.length;
          ranges.push({ start: i, end });
          i = end;
          continue;
        }
      }
      i = runEnd;
      continue;
    }

    i += 1;
  }

  // URLs outside code spans
  URL_RE.lastIndex = 0;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = URL_RE.exec(text)) !== null) {
    const start = urlMatch.index;
    const end = start + urlMatch[0].length;
    if (!ranges.some((r) => start >= r.start && start < r.end)) {
      ranges.push({ start, end });
    }
  }

  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TextRange[] = [];
  for (const r of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end) {
      merged[merged.length - 1] = { start: prev.start, end: Math.max(prev.end, r.end) };
    } else {
      merged.push(r);
    }
  }
  return merged;
}

export function isOverlappingMasked(start: number, end: number, masked: readonly TextRange[]): boolean {
  return masked.some((r) => start < r.end && end > r.start);
}

/**
 * Replace masked characters (except newlines) with spaces, keeping exact character offsets.
 */
export function blankMaskedRanges(text: string, masked: readonly TextRange[]): string {
  if (masked.length === 0) return text;
  const chars = text.split("");
  for (const r of masked) {
    for (let i = r.start; i < r.end && i < chars.length; i += 1) {
      if (chars[i] !== "\n") chars[i] = " ";
    }
  }
  return chars.join("");
}

export function tokenizeUnmasked(text: string, masked: readonly TextRange[]): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;

  const scanSlice = (start: number, end: number): void => {
    if (start >= end) return;
    TOKEN_RE.lastIndex = start;
    const slice = text.slice(0, end);
    let m: RegExpExecArray | null;
    while ((m = TOKEN_RE.exec(slice)) !== null) {
      const raw = m[0];
      tokens.push({
        raw,
        norm: normalizeToken(raw),
        start: m.index,
        end: m.index + raw.length,
      });
    }
  };

  for (const r of masked) {
    scanSlice(cursor, r.start);
    cursor = r.end;
  }
  scanSlice(cursor, text.length);
  return tokens;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
