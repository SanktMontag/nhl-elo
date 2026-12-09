// Deployment context (context_<season>.csv, linemates_<season>.csv): what explains a skater's raw 5v5 on-ice
// numbers. Plain TypeScript, no React.

import { posGroup } from "./skaters.ts";

/** One skater × team (or "ALL" for a traded player's whole season). Rates are xG per 60 at 5v5. */
export interface ContextRow {
  player_id: number; team: string; toi_5v5: number; raw_net60: number; own: number; teammates: number;
  opponents: number; zone: number; score_home: number; luck: number; qot: number; qoc: number; oz_pct: number | null;
  xgf60: number; xga60: number;
  /** Games with 5v5 ice time (absent in files written before the column was added). */
  gp?: number | null;
  /** The teammates part and the linemates' rating split by position (older files have none of these). */
  teammates_f?: number | null; teammates_d?: number | null; qot_f?: number | null; qot_d?: number | null;
}

export interface LinemateRow {
  player_id: number; team: string; mate_id: number; mate_pos?: "F" | "D"; toi_with: number; xgf_with: number; xga_with: number;
  toi_without: number; xgf_without: number; xga_without: number;
}

/** The parts of the raw number, in display order, with plain labels and definitions. */
export const PARTS: { key: keyof ContextRow; label: string; def: string }[] = [
  { key: "own", label: "His own play", def: "His 5v5 Impact (offence + defence): the part of the result the model credits to him after everything below." },
  { key: "teammates_f", label: "Forward linemates", def: "The ratings of the other forwards on the ice with him, added up over his shifts. Positive = he played with better-than-average forwards." },
  { key: "teammates_d", label: "Defence pair", def: "The ratings of the defencemen on the ice with him, added up over his shifts. Positive = he played with better-than-average defencemen." },
  { key: "opponents", label: "Opponents faced", def: "The ratings of the five skaters he faced. Positive = weaker opponents than average (they helped his numbers)." },
  { key: "zone", label: "Zone starts", def: "Shifts that started with an offensive-zone faceoff add expected goals for, defensive-zone starts add against." },
  { key: "score_home", label: "Score and home ice", def: "Teams that trail push and generate more; home teams do slightly better. This is how much his share of those situations moved his numbers." },
  { key: "luck", label: "Not explained", def: "What the model doesn't explain: swings in the chances and anything it doesn't measure. It's all expected goals, so goaltending isn't part of it. Over a few hundred minutes this is often the biggest part." },
];

/** Files written before the forward/defence split have one "His linemates" part instead of two. */
export const LEGACY_TEAMMATES = { key: "teammates" as keyof ContextRow, label: "His linemates",
  def: "The ratings of the other four skaters on the ice with him, averaged over his shifts. Positive = he played with better-than-average teammates." };
export const partsFor = (r: ContextRow) => (r.teammates_f == null || r.teammates_d == null
  ? PARTS.flatMap((p) => (p.key === "teammates_f" ? [LEGACY_TEAMMATES] : p.key === "teammates_d" ? [] : [p]))
  : PARTS);

/** "+0.12" / "−0.05" */
export const signed = (v: number | null | undefined, d = 2) =>
  v == null || Number.isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);

export const xgPct = (f: number, a: number) => (f + a > 0 ? f / (f + a) : null);

/** Percentile (0–100, higher = more of it) of `v` among `pool`. */
export function rankIn(pool: number[], v: number): number | null {
  const xs = pool.filter((x) => x != null && !Number.isNaN(x));
  if (!xs.length || v == null || Number.isNaN(v)) return null;
  const below = xs.filter((x) => x < v).length, eq = xs.filter((x) => x === v).length;
  return Math.round(((below + (eq - 1) / 2) / Math.max(xs.length - 1, 1)) * 100);
}

/** Minimum 5v5 minutes for the comparison pool (percentiles and the tick). */
export const POOL_MIN = 100;

/** The comparison pool: his position group, one row per skater (the whole season), 100+ 5v5 minutes. */
export function contextPool(ctx: ContextRow[], pos: Map<number, string>, id: number): ContextRow[] {
  const group = (p: number) => posGroup(pos.get(p) || "C");
  const one = new Map<number, ContextRow>();
  for (const x of ctx) if (x.team === "ALL" || !one.has(x.player_id)) one.set(x.player_id, x);
  return [...one.values()].filter((x) => x.toi_5v5 >= POOL_MIN && group(x.player_id) === group(id));
}

export function medianOf(pool: ContextRow[], k: keyof ContextRow): number | null {
  const xs = pool.map((x) => x[k] as number).filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  return xs.length ? xs[Math.floor(xs.length / 2)] : null;
}

export interface Deployment {
  parts: { label: string; v: number; typ: number | null }[];
  raw: number; rawTyp: number | null; scale: number; minutes: number;
}

/** One skater's breakdown (whole season if traded), with the same ticks and scale as the Player page. */
export function deploymentFor(ctx: ContextRow[], pos: Map<number, string>, id: number): Deployment | null {
  const mine = ctx.filter((x) => x.player_id === id);
  const r = mine.find((x) => x.team === "ALL") ?? mine[0];
  if (!r) return null;
  const pool = contextPool(ctx, pos, id);
  const parts = partsFor(r).map((p) => ({ label: p.label, v: r[p.key] as number, typ: medianOf(pool, p.key) }));
  const rawTyp = medianOf(pool, "raw_net60");
  const scale = Math.max(0.2, Math.abs(r.raw_net60), Math.abs(rawTyp ?? 0), ...parts.flatMap((p) => [Math.abs(p.v), Math.abs(p.typ ?? 0)]));
  return { parts, raw: r.raw_net60, rawTyp, scale, minutes: r.toi_5v5 };
}
