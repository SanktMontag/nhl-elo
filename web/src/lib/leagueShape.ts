// The league's spread of one stat as a smooth shape, with places on it. Pure functions: the Compare pages, the player pages'
// bars and rows all draw the same shape. The post card (lib/posts/compareShape.ts) has its own fixed scale.
import { avgOf, gap, metric, posGroup, qualifies, type Metric, type Skater } from "./skaters.ts";

export const STEPS = 90;
/** Fewer players than this and there's no shape worth drawing. */
const MIN_POOL = 30;

export interface Shape {
  /** A value's place across the plot, 0 to 100, better always to the right; stops at the ends. */
  at: (v: number) => number;
  /** The shape's height at a value, 0 to 1. */
  height: (v: number) => number;
  /** Outline points (place, height), left to right, and the middle half of the league. */
  pts: [number, number][]; mid: [number, number][];
  n: number;
}

const quantile = (s: number[], q: number) => { const p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };

/** Smoothing width: the usual rule of thumb, and at least most of a step for whole-number stats, so goals don't draw as spikes. */
export function bandwidth(sorted: number[], whole = false): number {
  const n = sorted.length, mean = sorted.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const iqr = (quantile(sorted, 0.75) - quantile(sorted, 0.25)) / 1.34;
  return Math.max((iqr > 0 ? Math.min(sd, iqr) : sd) * 0.9 * n ** -0.2, whole ? 0.7 : 1e-6);
}
/** Density at x. `floor`: values can't go below it, so what would spill over is folded back. */
export function kde(vals: number[], bw: number, x: number, floor?: number): number {
  let s = 0;
  for (const v of vals) {
    s += Math.exp(-0.5 * ((x - v) / bw) ** 2);
    if (floor != null) s += Math.exp(-0.5 * ((x - (2 * floor - v)) / bw) ** 2);
  }
  return s / (vals.length * bw * Math.sqrt(2 * Math.PI));
}

/** Everyone in his position group over the ice-time minimum. */
export const poolOf = (rows: Skater[], of: Skater, minToi: number) => rows.filter((r) => posGroup(r.pos) === posGroup(of.pos) && qualifies(r, minToi));
export const valuesOf = (m: Metric, pool: Skater[]) => pool.filter((r) => !m.tooFew?.(r)).map(m.get).filter((v): v is number => v != null && Number.isFinite(v)).sort((a, b) => a - b);

/** Nothing is drawn below a stat's floor (no one has fewer than 0 goals). */
const dens = (p: { vals: number[]; bw: number; floor?: number }, x: number) => (p.floor != null && x < p.floor - 1e-9 ? 0 : kde(p.vals, p.bw, x, p.floor));

// These three are in the same unit, so they share one scale: a narrower spread then looks narrower.
const TOGETHER = ["ev_net", "ev_off", "ev_def"];

/** Shapes for the given stats, wide enough to hold the given players and their ranges (up to half the league's width past it). */
export function shapes(ms: Metric[], pool: Skater[], players: Skater[]): Map<string, Shape> {
  const parts = ms.flatMap((m) => {
    const vals = valuesOf(m, pool);
    if (vals.length < MIN_POOL || vals[0] === vals[vals.length - 1]) return [];
    const floor = vals[0] >= 0 && !m.signed ? 0 : undefined, bw = bandwidth(vals, m.format === "int");
    let lo = quantile(vals, 0.005) - bw, hi = quantile(vals, 0.995) + bw;
    const room = (hi - lo) / 2, lo0 = lo, hi0 = hi;
    for (const p of players) {
      const v = m.get(p);
      if (v == null || m.tooFew?.(p)) continue;
      const mg = m.margin?.(p), g = mg != null && Number.isFinite(mg) ? mg : 0;
      lo = Math.min(lo, v, Math.max(v - g, lo0 - room)); hi = Math.max(hi, v, Math.min(v + g, hi0 + room));
    }
    const a = m.avg != null && players[0] ? avgOf(m, players[0]) : null;
    if (a != null) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
    // comparing two: room for the gap between them, which is drawn from average
    const g = players.length === 2 && a != null ? gap(m, players[0], players[1]) : null;
    if (g && a != null) {
      const mg = Number.isFinite(g.margin) ? g.margin : 0;
      lo = Math.min(lo, a + g.diff, Math.max(a + g.diff - mg, lo0 - room)); hi = Math.max(hi, a + g.diff, Math.min(a + g.diff + mg, hi0 + room));
    } else if (floor != null) lo = Math.max(lo, floor);
    return [{ m, vals, floor, bw, lo, hi }];
  });
  const shared = parts.filter((p) => TOGETHER.includes(p.m.key));
  if (shared.length > 1) { const lo = Math.min(...shared.map((p) => p.lo)), hi = Math.max(...shared.map((p) => p.hi)); for (const p of shared) { p.lo = lo; p.hi = hi; } }
  const drawn = parts.map((p) => {
    const xs = Array.from({ length: STEPS + 1 }, (_, i) => p.lo + ((p.hi - p.lo) * i) / STEPS);
    return { ...p, xs, ys: xs.map((x) => dens(p, x)) };
  });
  const topShared = Math.max(...drawn.filter((p) => shared.length > 1 && TOGETHER.includes(p.m.key)).flatMap((p) => p.ys));
  return new Map(drawn.map((p) => {
    const top = shared.length > 1 && TOGETHER.includes(p.m.key) ? topShared : Math.max(...p.ys), flip = p.m.better === "lower";
    const at = (v: number) => { const t = Math.min(1, Math.max(0, (v - p.lo) / (p.hi - p.lo))) * 100; return flip ? 100 - t : t; };
    const height = (v: number) => Math.min(1, dens(p, Math.min(p.hi, Math.max(p.lo, v))) / top);
    const line = (xs: number[]) => xs.map((x): [number, number] => [at(x), height(x)]).sort((a, b) => a[0] - b[0]);
    const q1 = quantile(p.vals, 0.25), q3 = quantile(p.vals, 0.75);
    return [p.m.key, { at, height, pts: line(p.xs), mid: line([q1, ...p.xs.filter((x) => x > q1 && x < q3), q3]), n: p.vals.length }];
  }));
}
export const shape = (m: Metric, pool: Skater[], players: Skater[]) => shapes([m], pool, players).get(m.key) ?? null;
export const metricsOf = (keys: string[], get: (k: string) => Metric | undefined = metric) => keys.map(get).filter((m): m is Metric => !!m);

/** Shapes for plain lists of numbers in one unit, on one shared scale, each with its own height. `v` is the player's own number. */
export function spreads<K extends string>(rows: { key: K; vals: (number | null | undefined)[]; v: number | null | undefined }[]): Map<K, Shape> {
  const parts = rows.flatMap((r) => {
    const vals = r.vals.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
    return vals.length < MIN_POOL || vals[0] === vals[vals.length - 1] ? [] : [{ ...r, vals, bw: bandwidth(vals) }];
  });
  const lo = Math.min(...parts.map((p) => Math.min(quantile(p.vals, 0.005) - p.bw, p.v ?? Infinity))), hi = Math.max(...parts.map((p) => Math.max(quantile(p.vals, 0.995) + p.bw, p.v ?? -Infinity)));
  const at = (v: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * 100;
  return new Map(parts.map((p) => {
    const q1 = quantile(p.vals, 0.25), q3 = quantile(p.vals, 0.75);
    // a narrow spread on a wide scale needs its own points, or its peak falls between two of them
    const own = Array.from({ length: 41 }, (_, i) => p.vals[0] + ((p.vals[p.vals.length - 1] - p.vals[0]) * i) / 40);
    const xs = [...Array.from({ length: STEPS + 1 }, (_, i) => lo + ((hi - lo) * i) / STEPS), ...own].filter((x) => x >= lo && x <= hi).sort((a, b) => a - b);
    const top = Math.max(...xs.map((x) => kde(p.vals, p.bw, x))), height = (v: number) => Math.min(1, kde(p.vals, p.bw, v) / top);
    const line = (x: number[]) => x.map((v): [number, number] => [at(v), height(v)]);
    return [p.key, { at, height, pts: line(xs), mid: line([q1, ...xs.filter((x) => x > q1 && x < q3), q3]), n: p.vals.length }];
  }));
}
