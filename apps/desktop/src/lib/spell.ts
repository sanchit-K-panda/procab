/**
 * Lazy, shared offline spell checker for the renderer.
 *
 * The 550 KB Hunspell dictionary is code-split (dynamic import) and built once ~1 s after launch,
 * so it never competes with the first paint or the orb animation.
 */
import { useSyncExternalStore } from "react";
import { collectVocabWords, createSpellChecker, SEED_VOCAB, type SpellChecker, type VocabEntry } from "@procab/engine";

let checker: SpellChecker | null = null;
let loading: Promise<SpellChecker> | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
  version += 1;
  for (const listener of listeners) listener();
}

export function getSpellChecker(): SpellChecker | null {
  return checker;
}

export function subscribeSpell(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getVersion = (): number => version;

/** Re-renders a component once the dictionary has finished loading (or custom words were added). */
export function useSpellVersion(): number {
  return useSyncExternalStore(subscribeSpell, getVersion, getVersion);
}

export function loadSpellChecker(entries: readonly VocabEntry[] = SEED_VOCAB): Promise<SpellChecker> {
  if (checker) {
    checker.addWords(collectVocabWords(entries));
    return Promise.resolve(checker);
  }
  loading ??= (async () => {
    const [aff, dic] = await Promise.all([
      import("@dictionary-en/index.aff?raw"),
      import("@dictionary-en/index.dic?raw"),
    ]);
    const built = createSpellChecker(aff.default, dic.default, collectVocabWords(entries));
    checker = built;
    emit();
    return built;
  })().catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** Schedules loading off the critical path; safe to call repeatedly. */
export function scheduleSpellLoad(entries: readonly VocabEntry[], delayMs = 1200): () => void {
  const timer = setTimeout(() => {
    void loadSpellChecker(entries).catch(() => undefined);
  }, delayMs);
  return () => clearTimeout(timer);
}
