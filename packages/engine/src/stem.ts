const CONTRACTION_CANON: Readonly<Record<string, string>> = {
  dont: "don't",
  wont: "won't",
  cant: "can't",
  doesnt: "doesn't",
  didnt: "didn't",
  isnt: "isn't",
  arent: "aren't",
  shouldnt: "shouldn't",
  wouldnt: "wouldn't",
  couldnt: "couldn't",
  wasnt: "wasn't",
  werent: "weren't",
  hasnt: "hasn't",
  havent: "haven't",
};

const TRAILING_PAREN_RE = /\s*\([^)]*\)\s*$/;

export function normalizeToken(raw: string): string {
  const lowered = raw.replace(/\u2019/g, "'").toLowerCase();
  return CONTRACTION_CANON[lowered] ?? lowered;
}

export function normalizePhrase(text: string): string {
  return text.trim().replace(/\u2019/g, "'").toLowerCase().split(/\s+/).join(" ");
}

/**
 * Conservative English stemmer for matching simple inflections (no heavy NLP dependency).
 */
export function lightStem(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith("ies") && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ing") && token.length > 6) {
    let stem = token.slice(0, -3);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      stem = stem.slice(0, -1);
    }
    return stem;
  }
  if (token.endsWith("ed") && token.length > 5) {
    let stem = token.slice(0, -2);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      stem = stem.slice(0, -1);
    }
    return stem;
  }
  if (token.endsWith("es") && token.length > 5 && "sxzho".includes(token[token.length - 3] ?? "")) {
    return token.slice(0, -2);
  }
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 4) {
    return token.slice(0, -1);
  }
  return token;
}

export function cleanReplacementTerm(term: string): string {
  if (term.includes("/")) {
    const first = term.split("/", 1)[0]?.trim() ?? term;
    return first.replace(TRAILING_PAREN_RE, "").trim() || term;
  }
  return term.replace(TRAILING_PAREN_RE, "").trim() || term;
}

export function matchCase(original: string, replacement: string): string {
  if (!original || !replacement) return replacement;
  const firstOrig = original[0] ?? "";
  const firstRepl = replacement[0] ?? "";
  if (firstOrig >= "A" && firstOrig <= "Z" && firstRepl >= "a" && firstRepl <= "z") {
    return firstRepl.toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function slugify(text: string): string {
  const slug = text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return slug || "term";
}

/**
 * Normalized Levenshtein similarity in [0, 1] for fast typo tolerance.
 */
export function similarityRatio(a: string, b: string): number {
  if (a === b) return 1;
  const la = a.length;
  const lb = b.length;
  if (la === 0 || lb === 0) return 0;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j += 1) prev[j] = j;

  for (let i = 1; i <= la; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (curr[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  const dist = prev[lb] ?? Math.max(la, lb);
  return 1 - dist / Math.max(la, lb);
}
