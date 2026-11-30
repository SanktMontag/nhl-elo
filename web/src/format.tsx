import type { Num } from "./data";

export const fmt = (v: Num | undefined, digits = 2) => (v == null || Number.isNaN(v) ? "–" : v.toFixed(digits));
export const pct = (v: Num | undefined, digits = 1) => (v == null || Number.isNaN(v) ? "–" : `${(v * 100).toFixed(digits)}%`);

/** Minutes as m:ss. */
export function mmss(minutes: Num | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return "–";
  const s = Math.round(minutes * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A signed number, blue above zero and red below, with an explicit sign so colour isn't the only cue. */
export function Signed({ v, digits = 2, scale = 1, suffix = "" }: { v: Num | undefined; digits?: number; scale?: number; suffix?: string }) {
  if (v == null || Number.isNaN(v)) return <span className="num">–</span>;
  const x = v * scale;
  const s = x.toFixed(digits);
  const zero = Number(s) === 0;
  const text = zero ? s.replace("-", "") : x > 0 ? `+${s}` : `−${s.slice(1)}`;
  return <span className={`num ${zero ? "" : x > 0 ? "good" : "bad"}`}>{text}{suffix}</span>;
}

/** "2026-11-29" -> "Nov 29, 2026" (the dates are calendar days, so no time zone shift). */
export function niceDate(iso: string | undefined, withYear = true): string {
  if (!iso) return "–";
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}
