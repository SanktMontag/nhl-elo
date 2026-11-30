import { useSyncExternalStore } from "react";
import { getLevel, subscribe } from "./lib/confidence";
import type { Num } from "./data";

export const fmt = (v: Num | undefined, digits = 2) => (v == null || Number.isNaN(v) ? "–" : v.toFixed(digits));
export const pct = (v: Num | undefined, digits = 1) => (v == null || Number.isNaN(v) ? "–" : `${(v * 100).toFixed(digits)}%`);

/** Minutes as m:ss. */
export function mmss(minutes: Num | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return "–";
  const s = Math.round(minutes * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** z for the reader's chosen confidence level (90% by default): a result is coloured only when its range excludes average. */
export { z } from "./lib/confidence";

/**
 * A signed number, with an explicit sign so colour isn't the only cue.
 * Colour: blue = clearly better than average, red = clearly worse, grey = within the margin of uncertainty
 * (|v| ≤ margin). Without a margin the number is coloured by sign; with neutral it isn't coloured at all.
 */
export function Signed({ v, digits = 2, scale = 1, suffix = "", margin, neutral = false }: {
  v: Num | undefined; digits?: number; scale?: number; suffix?: string; margin?: Num; neutral?: boolean;
}) {
  if (v == null || Number.isNaN(v)) return <span className="num">–</span>;
  const x = v * scale;
  const s = x.toFixed(digits);
  const zero = Number(s) === 0;
  const text = zero ? s.replace("-", "") : x > 0 ? `+${s}` : `−${s.slice(1)}`;
  const within = margin != null && !Number.isNaN(margin) && Math.abs(v) <= margin;
  const cls = neutral ? "" : zero || within ? "even" : x > 0 ? "good" : "bad";
  const title = within ? "Within the margin of uncertainty: can't be told apart from average yet" : undefined;
  return <span className={`num ${cls}`} title={title}>{text}{suffix}</span>;
}

/** "2026-11-29" -> "Nov 29, 2026" (the dates are calendar days, so no time zone shift). */
export function niceDate(iso: string | undefined, withYear = true): string {
  if (!iso) return "–";
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/** The reader's confidence level; re-renders the caller when it changes. */
export function useConfidence() {
  return useSyncExternalStore(subscribe, getLevel, getLevel);
}
