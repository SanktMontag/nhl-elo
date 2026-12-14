// The confidence level behind every "better / worse than average" colour on the site. 90% by default; the reader can
// pick another in the colour key, and the choice is remembered on their device. Plain TypeScript (no React) so
// lib/skaters.ts and any script can use it; scripts that never call setLevel get the 90% default.

export const LEVELS = [50, 68, 80, 90, 95] as const;
export type Level = (typeof LEVELS)[number];
export const DEFAULT_LEVEL: Level = 90;

/** Two-sided normal quantiles: the range ±z·SE holds the true value with the given probability. */
const Z: Record<Level, number> = { 50: 0.674, 68: 0.994, 80: 1.282, 90: 1.645, 95: 1.96 };

let level: Level = DEFAULT_LEVEL;
const listeners = new Set<() => void>();
const KEY = "nhl-elo:confidence";

try {
  const saved = Number(globalThis.localStorage?.getItem(KEY));
  if ((LEVELS as readonly number[]).includes(saved)) level = saved as Level;
} catch { /* no storage (private mode, Node): keep the default */ }

export const getLevel = (): Level => level;

/** Post cards always use this level, whatever the reader picked on the site: a card is shared away from its key. */
export const POST_LEVEL: Level = 90;
/** Runs f with the level set to l, without saving it or telling listeners (for building post cards). Synchronous only. */
export function atLevel<T>(l: Level, f: () => T): T {
  const was = level;
  level = l;
  try { return f(); } finally { level = was; }
}
/** z for the current level: margins are z × standard error. */
export const z = (): number => Z[level];
export const zFor = (l: Level): number => Z[l];

export function setLevel(l: Level) {
  if (l === level) return;
  level = l;
  try { globalThis.localStorage?.setItem(KEY, String(l)); } catch { /* ignore */ }
  for (const f of listeners) f();
}

export function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** How strongly to word a call at the current level: "Clearly" at 90%+, "Likely" at 80%, "Leans" below. */
export function strength(l: Level = level): "Clearly" | "Likely" | "Leans" {
  return l >= 90 ? "Clearly" : l >= 80 ? "Likely" : "Leans";
}

/** "is clearly" / "is likely" / "leans": the verb phrase for a sentence about a call ("Winterton leans above average"). */
export function callVerb(l: Level = level): "is clearly" | "is likely" | "leans" {
  return l >= 90 ? "is clearly" : l >= 80 ? "is likely" : "leans";
}
